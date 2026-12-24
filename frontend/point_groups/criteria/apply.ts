import { property, uniq, gt, lt, isNumber, isEqual } from "lodash";
import { TaggedPoint, TaggedPointGroup } from "farmbot";
import moment from "moment";
import { parseTimestamp } from "../../util/util";
import { PointGroupCriteria, DEFAULT_CRITERIA } from "./interfaces";

/** Check if day criteria field is unset. */
export const dayCriteriaEmpty =
  (dayCriteria: { op: ">" | "<", days_ago: number }) =>
    isEqual(dayCriteria, { op: "<", days_ago: 0 });

type PointCheck = (point: TaggedPoint) => boolean;

/** Prepare each field once for all points in the garden. */
const criteriaChecks = (
  criteria: PointGroupCriteria,
  key: keyof PointGroupCriteria,
  now: moment.Moment,
): PointCheck[] => {
  switch (key) {
    case "string_eq":
    case "number_eq": {
      const fields: [string, (string | number)[] | undefined][] =
        Object.entries(criteria[key]);
      if (fields.every(([, values]) => !values?.length)) { return []; }
      return fields.map(([field, values]) => {
        const read = property<object, string | number>(field);
        return point => !!values?.includes(read(point.body));
      });
    }
    case "number_gt":
    case "number_lt": {
      const compare = key == "number_gt" ? gt : lt;
      return Object.entries(criteria[key]).map(([field, value]) => {
        const read = property<object, number>(field);
        return point => isNumber(value) && compare(read(point.body), value);
      });
    }
    case "day": {
      if (dayCriteriaEmpty(criteria.day)) { return []; }
      const cutoff = moment(now).subtract(criteria.day.days_ago, "days").valueOf();
      return [point => {
        const date = point.body.pointer_type == "Plant"
          ? point.body.planted_at
          : point.body.created_at;
        if (!date) { return false; }
        const time = parseTimestamp(date);
        return criteria.day.op == "<" ? time > cutoff : time < cutoff;
      }];
    }
    default:
      return [() => false];
  }
};

/** Check if a point matches all criteria provided. */
export const selectPointsByCriteria = (
  criteria: PointGroupCriteria = DEFAULT_CRITERIA,
  allPoints: TaggedPoint[],
  now = moment(),
): TaggedPoint[] => {
  if (isEqual(criteria, DEFAULT_CRITERIA)) { return []; }
  const checks = Object.keys(criteria).flatMap(key =>
    criteriaChecks(criteria, key as keyof PointGroupCriteria, now));
  return allPoints.filter(point => checks.every(check => check(point)));
};

/** Return all points selected by group manual additions and criteria. */
export const pointsSelectedByGroup =
  (group: TaggedPointGroup, allPoints: TaggedPoint[]) => {
    const matches = selectPointsByCriteria(group.body.criteria, allPoints);
    if (!group.body.point_ids.length) { return uniq(matches); }
    const manualIds = new Set(group.body.point_ids);
    return uniq(allPoints
      .filter(p => manualIds.has(p.body.id || 0))
      .concat(matches));
  };
