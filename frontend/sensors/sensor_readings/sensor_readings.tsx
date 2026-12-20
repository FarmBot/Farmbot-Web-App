import React from "react";
import { memoize } from "lodash";
import { memoizeLast } from "../../util/memoize_last";
import { t } from "../../i18next_wrapper";
import { Popover } from "../../ui";
import { SensorReadingsProps, SensorReadingsState } from "./interfaces";
import { SensorReadingsTable } from "./table";
import { filterSensorReadings } from "./filter_readings";
import {
  TimePeriodSelection, DateDisplay, getEndDate,
} from "./time_period_selection";
import { LocationSelection, LocationDisplay } from "./location_selection";
import { SensorSelection } from "./sensor_selection";
import { TaggedSensor, TaggedSensorReading } from "farmbot";
import { AxisInputBoxGroupState } from "../../controls/interfaces";
import { SensorReadingsPlot } from "./graph";
import { Position } from "@blueprintjs/core";
import { AddSensorReadingMenu } from "./add_reading";
import { destroy } from "../../api/crud";
import { busy } from "../../toast/toast";

export class SensorReadings
  extends React.PureComponent<SensorReadingsProps, SensorReadingsState> {
  state: SensorReadingsState = {
    sensor: undefined,
    timePeriod: 3600 * 24,
    endDate: getEndDate(this.props.sensorReadings),
    xyzLocation: undefined,
    showPreviousPeriod: false,
    deviation: 0,
    hovered: undefined,
    addReadingMenuOpen: false,
  };

  /** Toggle display of previous time period. */
  togglePrevious = () =>
    this.setState({ showPreviousPeriod: !this.state.showPreviousPeriod });
  setSensor = (sensor: TaggedSensor | undefined) => this.setState({ sensor });
  setEndDate = (endDate: number) => this.setState({ endDate });
  setTimePeriod = (timePeriod: number) => this.setState({ timePeriod });
  setLocation = (xyzLocation: AxisInputBoxGroupState | undefined) =>
    this.setState({ xyzLocation });
  setDeviation = (deviation: number) => this.setState({ deviation });
  hover = (hovered: string | undefined) => this.setState({ hovered });
  clearFilters = () => this.setState({
    sensor: undefined,
    timePeriod: 3600 * 24,
    endDate: getEndDate(this.props.sensorReadings),
    xyzLocation: undefined,
    showPreviousPeriod: false,
    deviation: 0,
  });
  deleteSelected = (readings: TaggedSensorReading[]) => () => {
    if (!confirm(t("Delete {{count}} sensor readings?", {
      count: readings.length,
    }))) { return; }
    busy(t("Deleting {{count}} sensor readings...", { count: readings.length }));
    readings.map((reading, index) => {
      setTimeout(() => this.props.dispatch(destroy(reading.uuid)), index * 250);
    });
  };

  toggleAddReadingMenu = () => {
    this.setState({ addReadingMenuOpen: !this.state.addReadingMenuOpen });
  };

  // Share filtered periods across the chart, table, and delete button.
  filtered = memoizeLast(
    (readings: TaggedSensorReading[], state: SensorReadingsState) =>
      memoize(filterSensorReadings(readings, state)),
    ([prev, a], [next, b]) => prev === next && a.sensor === b.sensor
      && a.xyzLocation === b.xyzLocation && a.deviation === b.deviation
      && a.endDate === b.endDate && a.timePeriod === b.timePeriod
      && a.showPreviousPeriod === b.showPreviousPeriod);

  render() {
    const readingsForPeriod = this.filtered(this.props.sensorReadings, this.state);

    return <div className="sensor-history-widget">
      <div className="panel-header">
        <h2 className="panel-title">{t("History")}</h2>
        <div className="row">
          <button className={"fb-button red"}
            title={t("delete selected")}
            onClick={this.deleteSelected(readingsForPeriod("current"))}>
            {t("delete selected")}
          </button>
          <button className="fb-button gray"
            title={t("clear filters")}
            onClick={this.clearFilters}>
            {t("clear filters")}
          </button>
          <Popover position={Position.TOP} usePortal={false}
            isOpen={this.state.addReadingMenuOpen}
            target={<button className={"fb-button green"}
              title={t("add sensor reading")}
              onClick={this.toggleAddReadingMenu}>
              <i className={"fa fa-plus"} />
            </button>}
            content={<AddSensorReadingMenu
              sensors={this.props.sensors}
              closeMenu={this.toggleAddReadingMenu}
              timeSettings={this.props.timeSettings}
              dispatch={this.props.dispatch} />} />
        </div>
      </div>
      <div className="grid">
        <SensorSelection
          selectedSensor={this.state.sensor}
          sensors={this.props.sensors}
          setSensor={this.setSensor}
          allOption={true} />
        <TimePeriodSelection
          timePeriod={this.state.timePeriod}
          endDate={this.state.endDate}
          showPreviousPeriod={this.state.showPreviousPeriod}
          setEndDate={this.setEndDate}
          setPeriod={this.setTimePeriod}
          togglePrevious={this.togglePrevious} />
        <LocationSelection
          xyzLocation={this.state.xyzLocation}
          deviation={this.state.deviation}
          setLocation={this.setLocation}
          setDeviation={this.setDeviation} />
        <SensorReadingsPlot
          readingsForPeriod={readingsForPeriod}
          endDate={this.state.endDate}
          timeSettings={this.props.timeSettings}
          hover={this.hover}
          hovered={this.state.hovered}
          showPreviousPeriod={this.state.showPreviousPeriod}
          timePeriod={this.state.timePeriod} />
        <SensorReadingsTable
          dispatch={this.props.dispatch}
          readingsForPeriod={readingsForPeriod}
          sensors={this.props.sensors}
          timeSettings={this.props.timeSettings}
          hover={this.hover}
          hovered={this.state.hovered} />
      </div>
      <div className="sensor-history-footer">
        <DateDisplay
          endDate={this.state.endDate}
          showPreviousPeriod={this.state.showPreviousPeriod}
          timePeriod={this.state.timePeriod}
          timeSettings={this.props.timeSettings} />
        <LocationDisplay
          xyzLocation={this.state.xyzLocation}
          deviation={this.state.deviation} />
      </div>
    </div>;
  }
}
