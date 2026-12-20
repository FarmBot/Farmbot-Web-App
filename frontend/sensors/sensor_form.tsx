import React from "react";
import { SensorFormProps } from "./interfaces";
import { sortResourcesById } from "../util";
import { FBSelect, Row } from "../ui";
import { DeleteButton } from "../ui/delete_button";
import { edit } from "../api/crud";
import { t } from "../i18next_wrapper";
import { TaggedSensor } from "farmbot";
import { SensorType } from "farmbot/dist/resources/api_resources";
import {
  NameInputBox, PinDropdown, ModeDropdown,
} from "../controls/pin_form_fields";

export const SENSOR_TYPE_CHOICES = (): {
  label: string;
  value: SensorType;
}[] => [
  { label: t("Soil Moisture"), value: "soil_moisture" },
  { label: t("Tool Verification"), value: "tool_verification" },
  { label: t("Current"), value: "current" },
  { label: t("None"), value: "none" },
];

interface SensorRowProps {
  dispatch: Function;
  sensor: TaggedSensor;
}

export const SensorTypeDropdown = (props: SensorRowProps) => {
  const choices = SENSOR_TYPE_CHOICES();
  return <FBSelect
    list={choices}
    selectedItem={choices.find(choice =>
      choice.value == props.sensor.body.type)}
    onChange={choice => props.dispatch(edit(props.sensor, {
      type: choice.value as SensorType,
    }))} />;
};

const SensorRow = React.memo(({ dispatch, sensor }: SensorRowProps) =>
  <Row className="sensor-form-grid">
    <NameInputBox dispatch={dispatch} value={sensor.body.label} resource={sensor} />
    <PinDropdown dispatch={dispatch} value={sensor.body.pin} resource={sensor} />
    <ModeDropdown dispatch={dispatch} value={sensor.body.mode} resource={sensor} />
    <SensorTypeDropdown dispatch={dispatch} sensor={sensor} />
    <DeleteButton dispatch={dispatch} uuid={sensor.uuid} />
  </Row>);
SensorRow.displayName = "SensorRow";

export const SensorForm = (props: SensorFormProps) =>
  <div className="grid">
    {sortResourcesById(props.sensors).map(sensor =>
      <SensorRow key={sensor.uuid} sensor={sensor} dispatch={props.dispatch} />)}
  </div>;
