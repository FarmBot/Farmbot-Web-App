import { betterCompact } from "../util";
import { t } from "../i18next_wrapper";
import { TaggedPlantTemplate, TaggedPoint } from "farmbot";
import { deletePointsByIds } from "./delete_points";

export const deleteAllIds = (
  dispatch: Function,
  pointName: "plants" | "points" | "weeds",
  points: (TaggedPoint | TaggedPlantTemplate)[],
) =>
  (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    const ids = betterCompact(points.map(p =>
      p.kind == "Point" ? p.body.id : undefined));
    const count = ids.length;
    const message = pointName == "plants"
      ? t("Delete all {{ count }} plants in your main garden?", { count })
      : t("Delete all {{ count }} {{points}} in section?",
        { count, points: pointName });
    if (count && confirm(message)) {
      dispatch(deletePointsByIds(pointName, ids));
    }
  };
