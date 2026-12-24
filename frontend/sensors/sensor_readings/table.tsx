import React from "react";
import moment from "moment";
import { t } from "../../i18next_wrapper";
import { SensorReadingsTableProps, TableRowProps } from "./interfaces";
import { xyzTableEntry } from "../../logs/components/logs_table";
import { formatTime } from "../../util";
import { chunk, isUndefined, round } from "lodash";
import { useInventoryPage } from "../../farm_designer/inventory_list";
import { deleteReadings } from "../../api/delete_readings";

enum TableColWidth {
  sensor = 120,
  value = 40,
  mode = 50,
  location = 100,
  date = 95,
  bin = 30,
}

/** Separated to allow frozen header row while scrolling table body. */
export const TableHeader = () =>
  <table className="sensor-history-table-header">
    <thead>
      <tr>
        <th style={{ width: `${TableColWidth.sensor}px` }}>
          <label>
            {t("Sensor")}
          </label>
        </th>
        <th style={{ width: `${TableColWidth.value}px` }}>
          <label>
            {t("Value")}
          </label>
        </th>
        <th style={{ width: `${TableColWidth.mode}px` }}>
          <label>
            {t("Mode")}
          </label>
        </th>
        <th style={{ width: `${TableColWidth.location}px` }}>
          <label>
            {t("(x, y, z)")}
          </label>
        </th>
        <th style={{ width: `${TableColWidth.date}px` }}>
          <label>
            {t("Time")}
          </label>
        </th>
        <th style={{ width: `${TableColWidth.bin}px` }}>
          <label>
            {""}
          </label>
        </th>
      </tr>
    </thead>
  </table>;

/** Sensor reading. */
export const TableRow = React.memo((props: TableRowProps) => {
  const {
    sensorReading, timeSettings, period, sensorName, hover, hovered,
  } = props;
  const { uuid, body } = sensorReading;
  const { value, x, y, z, read_at, mode } = body;
  return <tr key={uuid} aria-rowindex={props.rowIndex}
    className={`table-row ${period} ${hovered === uuid ? "selected" : ""}`}
    onMouseEnter={() => hover(uuid)}
    onMouseLeave={() => hover(undefined)}>
    <td style={{ width: `${TableColWidth.sensor}px` }}>
      {sensorName}
    </td>
    <td style={{ width: `${TableColWidth.value}px` }}>
      {value}
    </td>
    <td style={{ width: `${TableColWidth.mode}px` }}>
      {mode > 0 ? t("Analog") : t("Digital")}
    </td>
    <td style={{ width: `${TableColWidth.location}px` }}>
      {!props.hideLocation && xyzTableEntry(x, y, z)}
      {!isUndefined(props.distance) && ` ${round(props.distance)}mm ${t("away")}`}
    </td>
    <td style={{ width: `${TableColWidth.date}px` }}>
      {formatTime(moment(read_at), timeSettings, "MMM D")}
    </td>
    <td style={{ width: `${TableColWidth.bin}px` }}>
      <i className={"fa fa-trash fb-icon-button invert"}
        title={t("Delete reading")}
        onClick={() => props.dispatch(deleteReadings([sensorReading]))} />
    </td>
  </tr>;
});

TableRow.displayName = "TableRow";

const PAGE_SIZE = 25;

const ReadingPage = (props: {
  first: boolean;
  count: number;
  children(): React.ReactNode;
}) => {
  const { ref, loaded } = useInventoryPage<HTMLTableSectionElement>(
    props.first, ".sensor-history-table");
  // Account for labels wrapping on narrow screens.
  React.useEffect(() => {
    const page = ref.current!;
    if (!props.first || !window.ResizeObserver) { return; }
    const observer = new ResizeObserver(([entry]) => {
      page.parentElement?.style.setProperty("--reading-height",
        entry.contentRect.height / props.count + "px");
    });
    observer.observe(page);
    return () => observer.disconnect();
  }, [ref, props.first, props.count]);
  const height = `calc(var(--reading-height, 3rem) * ${props.count})`;
  return <tbody ref={ref}>
    {loaded
      ? props.children()
      : <tr aria-hidden={true} style={{ height }} />}
  </tbody>;
};

export const SensorReadingsTable = (props: SensorReadingsTableProps) => {
  const names: Record<number, string> = {};
  props.sensors.forEach(x => names[x.body.pin || 0] = x.body.label);
  const rows = (["current", "previous"] as const).flatMap(period =>
    props.readingsForPeriod(period).map(reading => ({ reading, period })).reverse());
  return <div className="sensor-history-table">
    <TableHeader />
    <table className="sensor-history-table-contents" aria-rowcount={rows.length}>
      {chunk(rows, PAGE_SIZE).map((page, index) =>
        <ReadingPage key={index} first={index == 0} count={page.length}>
          {() => page.map(({ reading, period }, i) => {
            const { pin } = reading.body;
            return <TableRow
              rowIndex={index * PAGE_SIZE + i + 1}
              key={reading.uuid}
              dispatch={props.dispatch}
              sensorName={`${names[pin]} (pin ${pin})`}
              sensorReading={reading}
              timeSettings={props.timeSettings}
              period={period}
              hover={props.hover}
              hovered={props.hovered == reading.uuid ? reading.uuid : undefined} />;
          })}
        </ReadingPage>)}
    </table>
  </div>;
};
