import React from "react";
import moment from "moment";
import { t } from "../../i18next_wrapper";
import { TaggedLog, ALLOWED_MESSAGE_TYPES } from "farmbot";
import {
  LogsState, LogsTableProps, Filters, FilterPopoverProps,
} from "../interfaces";
import { isNumber, round } from "lodash";
import { TimeSettings } from "../../interfaces";
import { UUID } from "../../resources/interfaces";
import { Markdown, Popover } from "../../ui";
import { semverCompare, SemverResult, formatTime } from "../../util";
import { destroy } from "../../api/crud";
import { Position } from "@blueprintjs/core";
import { LogsFilterMenu } from "./filter_menu";

interface LogsRowProps extends TimeSettings {
  tlog: TaggedLog;
  dispatch: Function;
  markdown: boolean;
  showDate: boolean;
  fbosVersion: string | undefined;
}

export const logVersionMatch =
  (log: TaggedLog, fbosVersion: string | undefined) => {
    const { major_version, minor_version, patch_version } = log.body;
    const logVersionString = [
      major_version,
      minor_version,
      patch_version,
    ].join(".");
    return semverCompare(logVersionString, (fbosVersion || "").split("-")[0])
      == SemverResult.EQUAL;
  };

export const xyzTableEntry =
  (x: number | undefined, y: number | undefined, z: number | undefined) =>
    (isNumber(x) && isNumber(y) && isNumber(z))
      ? `(${round(x)}, ${round(y)}, ${round(z)})`
      : t("Unknown");

interface LogVerbositySaucerProps {
  uuid: UUID;
  verbosity: number | undefined;
  type: ALLOWED_MESSAGE_TYPES;
  dispatch: Function;
}

const LogVerbositySaucer = (props: LogVerbositySaucerProps) =>
  <div className="log-verbosity-saucer">
    <div className={`row saucer ${props.type}`}>
      <p style={{
        color: ["busy", "info"].includes(props.type) ? "black" : "white"
      }}>
        {(props.verbosity || 0) < 1 ? "" : props.verbosity}
      </p>
    </div>
  </div>;

/** A log is displayed in a single row of the logs table. */
const LogsRow = React.memo((props: LogsRowProps) => {
  const { tlog, dispatch, markdown } = props;
  const { uuid } = tlog;
  const { x, y, z, verbosity, type, created_at, message, id } = tlog.body;
  const at = moment.unix(created_at || NaN);
  const time = formatTime(at, props, props.showDate ? "MMM D" : "");
  return <tr key={uuid} id={"" + id}>
    <td>
      <i className={"fa fa-trash fb-icon-button invert"} title={t("delete log")}
        onClick={() => dispatch(destroy(uuid))} />
      <LogVerbositySaucer
        uuid={uuid} dispatch={dispatch} verbosity={verbosity} type={type} />
    </td>
    <td>
      {markdown ? <Markdown>{message}</Markdown> : message || t("Loading")}
    </td>
    <td>
      {xyzTableEntry(x, y, z)}
    </td>
    <td>
      {time.toLowerCase().includes("invalid") ? t("Unknown") : time}
      {!logVersionMatch(tlog, props.fbosVersion) &&
        <i className={"fa fa-exclamation-triangle"}
          style={{ color: "gray", marginLeft: "0.5rem" }}
          title={t("Log not sent by current version of FarmBot OS.")} />}
    </td>
  </tr>;
});

const LOG_TABLE_CLASS = [
  "logs-table",
].join(" ");

/** All log messages with select data in table form for display in the app. */
export const LogsTable = (props: LogsTableProps) => {
  const retentionDays = props.device.body.max_log_age_in_days || 60;
  const yesterday = moment.now() / 1000 - 24 * 60 * 60;
  const rows = filterByVerbosity(getFilterLevel(props.state), props.logs)
    .filter(bySearchTerm(props.state.searchTerm, props.timeSettings))
    .filter(log => !props.state.currentFbosOnly || !props.fbosVersion ||
      logVersionMatch(log, props.fbosVersion))
    .map((log: TaggedLog) =>
      <LogsRow
        key={log.uuid}
        tlog={log}
        dispatch={props.dispatch}
        markdown={props.state.markdown}
        fbosVersion={props.fbosVersion}
        showDate={(log.body.created_at || NaN) < yesterday}
        {...props.timeSettings} />);

  return <div className={"logs-table-wrapper"}>
    <table className={LOG_TABLE_CLASS}>
      <thead>
        <tr>
          <th><label><FilterPopover {...props} /></label></th>
          <th><label>{t("Message")}</label></th>
          <th><label>{t("(x, y, z)")}</label></th>
          <th><label>{t("Time")}</label></th>
        </tr>
      </thead>
      <tbody>
        {rows}
      </tbody>
      <tfoot>
        <tr className={"logs-retention-row"} key={"logs-retention-notice"}>
          <td colSpan={4}>
            {t("Logs older than {{ days }} days are automatically deleted", {
              days: retentionDays,
            })}
          </td>
        </tr>
      </tfoot>
    </table>
  </div>;
};

/** Pop-up with log verbosity filter settings. */
const FilterPopover = (props: FilterPopoverProps) => {
  const { filterActive } = props;
  return <div className={"logs-filter-settings-menu-button"}>
    <Popover position={Position.BOTTOM_RIGHT}
      target={<i className={"fa fa-filter"}
        style={{
          backgroundColor: filterActive ? "#6a4" : "",
          color: filterActive ? "white" : "#434343",
        }}
        title={t("edit filter settings")} />}
      content={<LogsFilterMenu
        toggle={props.toggle} state={props.state}
        toggleCurrentFbosOnly={props.toggleCurrentFbosOnly}
        setFilterLevel={props.setFilterLevel} />} />
  </div>;
};

/** Get current verbosity filter level for a message type from LogsState. */
const getFilterLevel = (state: LogsState) =>
  (type: keyof Filters): number => {
    const filterLevel = state[type];
    return isNumber(filterLevel) ? filterLevel : 1;
  };

/** Filter TaggedLogs by verbosity level using a fetch filter level function. */
export const filterByVerbosity =
  (getLevelFor: (type: keyof Filters) => number, logs: TaggedLog[]) => {
    return logs
      .filter((log: TaggedLog) => {
        const { type, verbosity } = log.body;
        const filterLevel = getLevelFor(type);
        // If verbosity is 0 (or == False), display if log type is enabled
        const displayLog = verbosity
          ? verbosity <= filterLevel
          : filterLevel != 0;
        return displayLog;
      });
  };

export const bySearchTerm = (searchTerm: string, timeSettings: TimeSettings) => {
  const term = searchTerm.toLowerCase();
  return ({ body }: TaggedLog) => {
    if (!term) { return true; }
    const { x, y, z, created_at, message, type } = body;
    return message.toLowerCase().includes(term)
      || type.toLowerCase().includes(term)
      || xyzTableEntry(x, y, z).includes(term)
      || formatTime(moment.unix(created_at || NaN), timeSettings, "MMM D")
        .toLowerCase().includes(term);
  };
};
