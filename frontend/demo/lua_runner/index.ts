import { findSequenceById } from "../../resources/selectors";
import { ResourceIndex, VariableNameSet } from "../../resources/interfaces";
import { ParameterApplication, Point, SequenceBodyItem } from "farmbot";
import { planLua, runLua } from "./run";
import {
  expandActions, expandActionsFromPosition, getPinValuesAfterActions,
  getPositionAfterActions, runPlannedActions,
} from "./actions";
import { Action, XyzNumber } from "./interfaces";
import { csToLua, moveAction, writePinAction } from "./util";
import { error } from "../../toast/toast";
import { getGroupPoints } from "./stubs";

const sequenceCallKey = (
  sequenceId: number,
  bodyVariables: ParameterApplication[] | undefined,
) =>
  bodyVariables?.length
    ? `${sequenceId}:${
      bodyVariables
        .map(variable => JSON.stringify(variable.args))
        .join("|")
    }`
    : "" + sequenceId;

export const runDemoLuaCode = (luaCode: string) =>
  runPlannedActions(planLua(0, luaCode, []), []);

const sequenceVariables = (
  varData: VariableNameSet | undefined,
  bodyVariables: ParameterApplication[] = [],
): ParameterApplication[] => {
  const locals: ParameterApplication[] = Object.values(varData || {})
    .map(v => v?.celeryNode)
    .filter(v => v?.kind == "variable_declaration")
    .filter(v => !bodyVariables.some(arg => arg.args.label == v.args.label))
    .map(v => ({ kind: "parameter_application", args: v.args }));
  return [...locals, ...bodyVariables];
};

const groupVariable = (variables: ParameterApplication[]) => {
  const args = variables[0]?.args;
  return args?.data_value.kind == "point_group"
    ? { label: args.label, id: args.data_value.args.point_group_id }
    : undefined;
};

// Each Lua step needs the previous step's predicted coordinates and pin state.
// Yield its inputs so previews can evaluate inline and live demos can pause.
function* sequenceSteps(
  depth: number,
  resources: ResourceIndex,
  sequenceId: number,
  bodyVariables: ParameterApplication[] | undefined,
  sequenceStack: string[] = [],
  currentPosition?: XyzNumber,
  currentPins?: Record<number, number>,
): Generator<Parameters<typeof runLua>, Action[], Action[]> {
  if (depth > 100) {
    error("Maximum call depth exceeded.");
    return [];
  }
  const callKey = sequenceCallKey(sequenceId, bodyVariables);
  if (sequenceStack.includes(callKey)) {
    error("Maximum call depth exceeded.");
    return [];
  }
  sequenceStack.push(callKey);
  const sequence = findSequenceById(resources, sequenceId);
  const variables = sequenceVariables(
    resources.sequenceMetas[sequence.uuid], bodyVariables);
  const actions: Action[] = [];
  const group = groupVariable(variables);
  if (group) {
    let loopCurrent =
      getPositionAfterActions(actions, variables, currentPosition);
    for (const p of getGroupPoints(resources, group.id)) {
      const pointValue: Point = {
        kind: "point", args: {
          pointer_type: p.body.pointer_type,
          pointer_id: p.body.id as number,
        }
      };
      const pointVariables: ParameterApplication[] = [{
        kind: "parameter_application",
        args: { label: group.label, data_value: pointValue }
      }];
      const loopSeqActions = yield* sequenceSteps(
        depth + 1,
        resources,
        sequence.body.id as number,
        pointVariables,
        sequenceStack,
        loopCurrent,
        getPinValuesAfterActions(actions, currentPins));
      if (loopCurrent) {
        const expanded = expandActionsFromPosition(
          loopSeqActions,
          pointVariables,
          loopCurrent,
        );
        actions.push(...expanded.actions);
        loopCurrent = expanded.current;
      } else {
        actions.push(...expandActions(loopSeqActions, pointVariables));
      }
    }
    sequenceStack.pop();
    return actions;
  }
  for (const step of sequence.body.body as SequenceBodyItem[]) {
    // Built-in commands just queue actions. Only Lua and nested sequences
    // need the predicted position and pins during collection.
    if (step.kind == "move") {
      actions.push(moveAction(step, variables));
      continue;
    }
    if (step.kind == "write_pin") {
      const action = writePinAction(step.args);
      if (action) { actions.push(action); }
      continue;
    }
    if (step.kind != "execute" && step.kind != "lua") {
      actions.push(...(yield [depth, csToLua(step), variables]));
      continue;
    }
    const position = getPositionAfterActions(actions, variables, currentPosition);
    const pins = getPinValuesAfterActions(actions, currentPins);
    if (step.kind == "execute") {
      const seqActions = yield* sequenceSteps(
        depth + 1,
        resources,
        step.args.sequence_id,
        step.body,
        sequenceStack,
        position,
        pins);
      actions.push(...seqActions);
    } else {
      actions.push(...(yield [depth, step.args.lua, variables, position, pins]));
    }
  }
  sequenceStack.pop();
  return actions;
}

export function collectDemoSequenceActions(
  ...args: Parameters<typeof sequenceSteps>
) {
  const steps = sequenceSteps(...args);
  let step = steps.next();
  while (!step.done) { step = steps.next(runLua(...step.value)); }
  return step.value;
}

function* planSequence(...args: Parameters<typeof sequenceSteps>) {
  const steps = sequenceSteps(...args);
  let step = steps.next();
  while (!step.done) { step = steps.next(yield* planLua(...step.value)); }
  return step.value;
}

export const runDemoSequence = (
  resources: ResourceIndex,
  sequenceId: number,
  variables: ParameterApplication[] | undefined,
) => runPlannedActions(planSequence(0, resources, sequenceId, variables), variables);

export { csToLua };
