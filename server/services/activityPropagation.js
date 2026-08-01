import CourseSubject from '../models/CourseSubject.js';
import Subject from '../models/Subject.js';

// Push a course's default-activity template onto everything that belongs to
// that course: the admin-facing CourseSubject templates and every student's
// personal Subject copy.
//
// Students keep the points they already earned for activities whose id
// survives the edit (clamped to the new max). Brand-new activities start at 0
// and removed ones disappear. Ids are stable across a label rename because the
// settings editor sends the existing id back, so renaming "Mock" to "Mock Test"
// does not wipe anyone's progress.
export async function propagateCourseActivities(courseId, activities) {
  if (!courseId) return { templates: 0, subjects: 0 };
  return propagate({ courseId: String(courseId) }, activities, true);
}

// Same merge, scoped to one subject name inside a course — used when an admin
// edits a single subject's activities from the dashboard.
export async function propagateSubjectActivities(courseId, name, activities) {
  if (!courseId || !name) return { templates: 0, subjects: 0 };
  const { subjects } = await propagate({ courseId: String(courseId), name }, activities, false);
  return { templates: 0, subjects };
}

async function propagate(filter, activities, includeTemplates) {
  const list = (activities || []).map(a => ({ id: a.id, label: a.label, max: Number(a.max) }));
  if (list.length === 0) return { templates: 0, subjects: 0 };

  const tplResult = includeTemplates
    ? await CourseSubject.updateMany(filter, { $set: { activities: list } })
    : null;

  // Aggregation-pipeline update so every matching doc is rewritten in a single
  // round trip — matters for courses with tens of thousands of subject docs.
  const mergedActivities = {
    $map: {
      input: list,
      as: 'na',
      in: {
        id: '$$na.id',
        label: '$$na.label',
        max: '$$na.max',
        value: {
          $let: {
            vars: {
              prev: {
                $ifNull: [
                  {
                    $arrayElemAt: [
                      {
                        $filter: {
                          input: { $ifNull: ['$activities', []] },
                          as: 'oa',
                          cond: { $eq: ['$$oa.id', '$$na.id'] },
                        },
                      },
                      0,
                    ],
                  },
                  {},
                ],
              },
            },
            in: { $min: [{ $max: [{ $ifNull: ['$$prev.value', 0] }, 0] }, '$$na.max'] },
          },
        },
      },
    },
  };

  const subResult = await Subject.updateMany(filter, [{ $set: { activities: mergedActivities } }]);

  return {
    templates: tplResult?.modifiedCount || 0,
    subjects: subResult?.modifiedCount || 0,
  };
}

