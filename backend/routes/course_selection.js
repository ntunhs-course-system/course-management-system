const express = require('express');
const { appDb, courseDb } = require('../db');
const { loginRequired } = require('../middleware/auth');
const { sendError } = require('../utils/errors');

const router = express.Router();

const COURSE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const MIN_RECOMMENDED_CREDITS = 9;
const MAX_RECOMMENDED_CREDITS = 25;

appDb.exec(`
  CREATE TABLE IF NOT EXISTS mock_selections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    semester TEXT NOT NULL,
    course_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, semester, course_id)
  );
  CREATE INDEX IF NOT EXISTS idx_mock_selections_user_semester
    ON mock_selections (user_id, semester, id);
`);

function sendConflictError(res, code, message, extra) {
  return res.status(409).json({
    error: {
      code,
      message,
      ...(extra && typeof extra === 'object' ? extra : {}),
    },
  });
}

function buildCreditReminder(credits) {
  const total = Number(credits) || 0;
  const belowMin = total < MIN_RECOMMENDED_CREDITS;
  const aboveMax = total > MAX_RECOMMENDED_CREDITS;
  const inRecommendedRange = !belowMin && !aboveMax;

  let level = 'ok';
  let message = `目前學分 ${total} 學分，位於 ${MIN_RECOMMENDED_CREDITS}–${MAX_RECOMMENDED_CREDITS} 學分建議區間內`;

  if (belowMin) {
    level = 'warning';
    message = `學分提醒：目前 ${total} 學分，低於 ${MIN_RECOMMENDED_CREDITS}–${MAX_RECOMMENDED_CREDITS} 學分下限（尚差 ${MIN_RECOMMENDED_CREDITS - total} 學分）`;
  } else if (aboveMax) {
    level = 'warning';
    message = `學分提醒：目前 ${total} 學分，高於 ${MIN_RECOMMENDED_CREDITS}–${MAX_RECOMMENDED_CREDITS} 學分上限（超出 ${total - MAX_RECOMMENDED_CREDITS} 學分）`;
  }

  return {
    min_credits: MIN_RECOMMENDED_CREDITS,
    max_credits: MAX_RECOMMENDED_CREDITS,
    total_credits: total,
    below_min: belowMin,
    above_max: aboveMax,
    in_recommended_range: inRecommendedRange,
    level,
    has_reminder: !inRecommendedRange,
    message,
  };
}

const listUserCourseIdsBySemester = appDb.prepare(`
  SELECT course_id
    FROM mock_selections
   WHERE user_id = ? AND semester = ?
   ORDER BY id ASC
`);

const insertMockSelection = appDb.prepare(`
  INSERT INTO mock_selections (user_id, semester, course_id)
  VALUES (?, ?, ?)
`);

const deleteMockSelection = appDb.prepare(`
  DELETE FROM mock_selections
   WHERE user_id = ? AND semester = ? AND course_id = ?
`);

const clearMockSelectionsBySemester = appDb.prepare(`
  DELETE FROM mock_selections
   WHERE user_id = ? AND semester = ?
`);

const getCourseByNo = courseDb.prepare(`
  SELECT id, semester, course_no, name, department, class_name, teachers,
         credits, course_type, time_text, classroom
    FROM courses
   WHERE course_no = ?
`);

const getTimeslotsByCourseId = courseDb.prepare(`
  SELECT course_id, weekday, start_period, end_period
    FROM course_timeslots
   WHERE course_id = ?
   ORDER BY weekday, start_period
`);

function parseCourseId(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!COURSE_ID_RE.test(trimmed)) return null;
  return trimmed;
}

function parseSemester(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function findOverlappingTimeslots(targetSlots, existingCoursesWithSlots) {
  const conflicts = [];

  for (const existing of existingCoursesWithSlots) {
    const overlappingSlots = [];
    for (const a of targetSlots) {
      for (const b of existing.timeslots) {
        if (a.weekday === b.weekday && a.start_period <= b.end_period && a.end_period >= b.start_period) {
          overlappingSlots.push({
            weekday: a.weekday,
            target_periods: [a.start_period, a.end_period],
            conflict_periods: [b.start_period, b.end_period],
            overlap_start: Math.max(a.start_period, b.start_period),
            overlap_end: Math.min(a.end_period, b.end_period),
          });
        }
      }
    }

    if (overlappingSlots.length > 0) {
      conflicts.push({
        course_id: existing.course_no,
        course_no: existing.course_no,
        name: existing.name,
        teachers: existing.teachers,
        time_text: existing.time_text,
        overlapping_slots: overlappingSlots,
      });
    }
  }

  return conflicts;
}

function loadUserSchedule(userId, semester) {
  const rows = listUserCourseIdsBySemester.all(userId, semester);
  const courses = [];
  let totalCredits = 0;

  for (const row of rows) {
    const course = getCourseByNo.get(row.course_id);
    if (!course) continue;
    const credits = Number(course.credits) || 0;
    totalCredits += credits;
    courses.push({
      ...course,
      timeslots: getTimeslotsByCourseId.all(course.id),
    });
  }

  const internalConflicts = [];
  for (let i = 0; i < courses.length; i++) {
    for (let j = i + 1; j < courses.length; j++) {
      const overlaps = findOverlappingTimeslots(courses[i].timeslots, [courses[j]]);
      if (overlaps.length > 0) {
        internalConflicts.push({
          course_a: { id: courses[i].course_no, course_no: courses[i].course_no, name: courses[i].name },
          course_b: { id: courses[j].course_no, course_no: courses[j].course_no, name: courses[j].name },
          overlapping_slots: overlaps[0].overlapping_slots,
        });
      }
    }
  }

  return {
    semester,
    total_credits: totalCredits,
    credit_reminder: buildCreditReminder(totalCredits),
    count: courses.length,
    courses,
    conflicts: internalConflicts,
  };
}

router.get('/', loginRequired, (req, res, next) => {
  try {
    const semester = parseSemester(req.query.semester);
    if (!semester) {
      return sendError(res, 400, 'VALIDATION_ERROR', '請指定學期 semester，例如 ?semester=115-1');
    }
    const schedule = loadUserSchedule(req.user.id, semester);
    return res.json(schedule);
  } catch (err) {
    return next(err);
  }
});

router.post('/check', loginRequired, (req, res, next) => {
  try {
    const semester = parseSemester(req.query.semester || req.body?.semester);
    const courseId = parseCourseId(req.body?.course_id);
    if (!semester || !courseId) {
      return sendError(res, 400, 'VALIDATION_ERROR', '請提供有效的學期 semester 與課號 course_id');
    }

    const targetCourse = getCourseByNo.get(courseId);
    if (!targetCourse) {
      return sendError(res, 404, 'NOT_FOUND', '找不到這門課');
    }
    if (targetCourse.semester !== semester) {
      return sendError(res, 400, 'VALIDATION_ERROR', '課程所屬學期與查詢學期不一致');
    }

    const existingSchedule = loadUserSchedule(req.user.id, semester);
    const alreadySelected = existingSchedule.courses.some((c) => c.course_no === courseId);
    const targetSlots = getTimeslotsByCourseId.all(targetCourse.id);
    const conflicts = alreadySelected
      ? []
      : findOverlappingTimeslots(targetSlots, existingSchedule.courses);
    const courseCredits = Number(targetCourse.credits) || 0;
    const projectedCredits = alreadySelected
      ? existingSchedule.total_credits
      : existingSchedule.total_credits + courseCredits;

    return res.json({
      semester,
      course_id: courseId,
      already_selected: alreadySelected,
      has_conflict: conflicts.length > 0,
      conflicts,
      current_credits: existingSchedule.total_credits,
      projected_credits: projectedCredits,
      current_credit_reminder: existingSchedule.credit_reminder,
      projected_credit_reminder: buildCreditReminder(projectedCredits),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', loginRequired, (req, res, next) => {
  try {
    const semester = parseSemester(req.body?.semester || req.query.semester);
    const courseId = parseCourseId(req.body?.course_id);
    const force = req.body?.force === true;

    if (!semester || !courseId) {
      return sendError(res, 400, 'VALIDATION_ERROR', '請提供有效的學期 semester 與課號 course_id');
    }

    const targetCourse = getCourseByNo.get(courseId);
    if (!targetCourse) {
      return sendError(res, 404, 'NOT_FOUND', '找不到這門課');
    }
    if (targetCourse.semester !== semester) {
      return sendError(res, 400, 'VALIDATION_ERROR', '課程所屬學期與預選學期不一致');
    }

    const existingSchedule = loadUserSchedule(req.user.id, semester);
    if (existingSchedule.courses.some((c) => c.course_no === courseId)) {
      return sendConflictError(res, 'ALREADY_SELECTED', '這門課已在你的預選清單中');
    }

    const targetSlots = getTimeslotsByCourseId.all(targetCourse.id);
    const conflicts = findOverlappingTimeslots(targetSlots, existingSchedule.courses);

    if (conflicts.length > 0 && !force) {
      return sendConflictError(res, 'SCHEDULE_CONFLICT', '課程時段與已預選課程衝堂', {
        conflicts,
      });
    }

    try {
      insertMockSelection.run(req.user.id, semester, courseId);
    } catch (err) {
      if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
        return sendConflictError(res, 'ALREADY_SELECTED', '這門課已在你的預選清單中');
      }
      throw err;
    }

    const updated = loadUserSchedule(req.user.id, semester);
    return res.status(201).json({
      ok: true,
      has_conflict: conflicts.length > 0,
      conflicts,
      schedule: updated,
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:courseId', loginRequired, (req, res, next) => {
  try {
    const semester = parseSemester(req.query.semester || req.body?.semester);
    const courseId = parseCourseId(req.params.courseId);
    if (!semester || !courseId) {
      return sendError(res, 400, 'VALIDATION_ERROR', '請提供有效的學期 semester 與課程編號');
    }

    const info = deleteMockSelection.run(req.user.id, semester, courseId);
    if (info.changes === 0) {
      return sendError(res, 404, 'NOT_FOUND', '預選清單中沒有這門課');
    }

    return res.json({
      ok: true,
      schedule: loadUserSchedule(req.user.id, semester),
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/', loginRequired, (req, res, next) => {
  try {
    const semester = parseSemester(req.query.semester || req.body?.semester);
    if (!semester) {
      return sendError(res, 400, 'VALIDATION_ERROR', '請指定學期 semester，例如 ?semester=115-1');
    }

    clearMockSelectionsBySemester.run(req.user.id, semester);
    return res.json({
      ok: true,
      schedule: loadUserSchedule(req.user.id, semester),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
