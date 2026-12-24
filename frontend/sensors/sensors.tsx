import React from "react";
import { connect } from "react-redux";
import {
  DesignerPanel, DesignerPanelContent,
} from "../farm_designer/designer_panel";
import { Panel } from "../farm_designer/panel_header";
import { uniq } from "lodash";
import { BotState } from "../devices/interfaces";
import {
  FirmwareHardware, TaggedPeripheral, TaggedSensor, TaggedSensorReading,
} from "farmbot";
import { SensorState } from "./interfaces";
import { Everything, TimeSettings } from "../interfaces";
import { memoizeLast } from "../util/memoize_last";
import { ResourceIndex } from "../resources/interfaces";
import { getFbosConfig } from "../resources/getters";
import {
  getFwHardwareValue,
} from "../settings/firmware/firmware_hardware_support";
import {
  maybeGetTimeSettings, selectAllPeripherals, selectAllSensorReadings,
  selectAllSensors,
} from "../resources/selectors";
import { SensorReadings } from "./sensor_readings/sensor_readings";
import { Sensors } from ".";
import { isBotOnlineFromState } from "../devices/must_be_online";

export interface DesignerSensorsProps {
  bot: BotState;
  sensors: TaggedSensor[];
  peripherals: TaggedPeripheral[];
  dispatch: Function;
  firmwareHardware: FirmwareHardware | undefined;
  sensorReadings: TaggedSensorReading[];
  timeSettings: TimeSettings;
}

const readings = memoizeLast(selectAllSensorReadings, ([a], [b]) =>
  a.byKind.SensorReading === b.byKind.SensorReading);
const timeSettings = memoizeLast(maybeGetTimeSettings, ([a], [b]) =>
  a.byKind.Device === b.byKind.Device &&
  a.byKind.WebAppConfig === b.byKind.WebAppConfig);

const sensorData = memoizeLast((index: ResourceIndex) => ({
  sensors: uniq(selectAllSensors(index)),
  peripherals: uniq(selectAllPeripherals(index)),
  sensorReadings: readings(index),
  timeSettings: timeSettings(index),
  firmwareHardware: getFwHardwareValue(getFbosConfig(index)),
}));

export const mapStateToProps = (props: Everything): DesignerSensorsProps => ({
  dispatch: props.dispatch,
  bot: props.bot,
  ...sensorData(props.resources.index),
});

export class RawDesignerSensors
  extends React.Component<DesignerSensorsProps, SensorState> {
  state = { isEditing: false };

  get arduinoBusy() {
    return !!this.props.bot.hardware.informational_settings.busy;
  }

  get botOnline() {
    return isBotOnlineFromState(this.props.bot);
  }

  render() {
    return <DesignerPanel panelName={"sensors"} panel={Panel.Sensors}>
      <DesignerPanelContent panelName={"sensors"}>
        <Sensors
          firmwareHardware={this.props.firmwareHardware}
          bot={this.props.bot}
          sensors={this.props.sensors}
          peripherals={this.props.peripherals}
          dispatch={this.props.dispatch}
          disabled={this.arduinoBusy || !this.botOnline} />
        <hr />
        <SensorReadings
          sensorReadings={this.props.sensorReadings}
          sensors={this.props.sensors}
          timeSettings={this.props.timeSettings}
          dispatch={this.props.dispatch} />
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}

export const DesignerSensors = connect(mapStateToProps)(RawDesignerSensors);
export default DesignerSensors;
