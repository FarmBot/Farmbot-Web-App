import { Everything } from "../interfaces";
import {
  selectAllTools, maybeFindToolById, maybeGetToolSlot, maybeFindToolSlotById,
  selectAllToolSlotPointers,
  getDeviceAccountSettings,
  selectAllSensors,
  selectAllPointGroups,
  selectAllActivePoints,
  selectAllPeripherals,
} from "../resources/selectors";
import { validBotLocationData } from "../util/location";
import { ResourceIndex, UUID } from "../resources/interfaces";
import { memoizeLast } from "../util/memoize_last";
import {
  getFwHardwareValue,
} from "../settings/firmware/firmware_hardware_support";
import { getFbosConfig } from "../resources/getters";
import { getWebAppConfigValue } from "../config_storage/actions";
import {
  AddEditToolSlotPropsBase, AddToolSlotProps, EditToolSlotProps, ToolsProps,
} from "./interfaces";
import { isBotOnlineFromState } from "../devices/must_be_online";
import { validGoButtonAxes } from "../farm_designer/move_to";
import { selectPeripheralValues } from "../farm_designer/peripheral_values";

const isActive = (toolSlots: ReturnType<typeof selectAllToolSlotPointers>) =>
  (toolId: number | undefined) =>
    !!(toolId && toolSlots.map(x => x.body.tool_id).includes(toolId));

const toolData = memoizeLast((index: ResourceIndex) => {
  const toolSlots = selectAllToolSlotPointers(index);
  return {
    tools: selectAllTools(index),
    toolSlots,
    findTool: (id: number) => maybeFindToolById(index, id),
    device: getDeviceAccountSettings(index),
    sensors: selectAllSensors(index),
    peripherals: selectAllPeripherals(index),
    firmwareHardware: getFwHardwareValue(getFbosConfig(index)),
    isActive: isActive(toolSlots),
    groups: selectAllPointGroups(index),
    allPoints: selectAllActivePoints(index),
  };
});

export const mapStateToProps = (props: Everything): ToolsProps => {
  const data = toolData(props.resources.index);
  return {
    ...data,
    dispatch: props.dispatch,
    peripheralValues: selectPeripheralValues(
      data.peripherals, props.bot.hardware.pins),
    bot: props.bot,
    hoveredToolSlot: props.resources.consumers.farm_designer.hoveredToolSlot,
  };
};

const mapStateToPropsAddEditBase = (props: Everything):
  AddEditToolSlotPropsBase => {
  const getWebAppConfig = getWebAppConfigValue(() => props);
  return {
    tools: selectAllTools(props.resources.index),
    dispatch: props.dispatch,
    botPosition: validBotLocationData(props.bot.hardware.location_data).position,
    findTool: (id: number) => maybeFindToolById(props.resources.index, id),
    firmwareHardware: getFwHardwareValue(getFbosConfig(props.resources.index)),
    isActive: isActive(selectAllToolSlotPointers(props.resources.index)),
    botOnline: isBotOnlineFromState(props.bot),
    arduinoBusy: props.bot.hardware.informational_settings.busy,
    getValue: getWebAppConfig,
    defaultAxes: validGoButtonAxes(getWebAppConfig),
    movementState: props.app.movement,
  };
};

export const mapStateToPropsAdd = (props: Everything): AddToolSlotProps => {
  const stateToProps = mapStateToPropsAddEditBase(props) as AddToolSlotProps;
  stateToProps.findToolSlot = (uuid: UUID | undefined) =>
    maybeGetToolSlot(props.resources.index, uuid);
  return stateToProps;
};

export const mapStateToPropsEdit = (props: Everything): EditToolSlotProps => {
  const stateToProps = mapStateToPropsAddEditBase(props) as EditToolSlotProps;
  stateToProps.findToolSlot = (id: string) =>
    maybeFindToolSlotById(props.resources.index, parseInt(id));
  return stateToProps;
};
