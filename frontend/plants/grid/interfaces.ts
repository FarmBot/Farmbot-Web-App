import { BotPosition } from "../../devices/interfaces";
import {
  DesignerState, ThreeDDesignerState,
} from "../../farm_designer/interfaces";

export type PlantGridKey =
  | "startX"
  | "startY"
  | "spacingH"
  | "spacingV"
  | "numPlantsH"
  | "numPlantsV";
export type PlantGridData = Record<PlantGridKey, number>;

export interface PlantGridState {
  status: "clean" | "dirty",
  saving: boolean;
  grid: PlantGridData;
  gridId: string;
  gridUuids: string[];
  offsetPacking: boolean;
  cameraView: boolean;
  previous: string;
  autoPreview: boolean;
  isOpen: boolean;
}

export interface PlantGridProps {
  xy_swap: boolean;
  openfarm_slug?: string;
  itemName: string;
  dispatch: Function;
  botPosition: BotPosition;
  spread?: number | undefined;
  radius?: number;
  close?: () => void;
  z?: number;
  meta?: Record<string, string | undefined>;
  designer?: DesignerState;
  collapsible?: boolean;
  open?: boolean;
}

export interface PlantGridInitOption {
  grid: PlantGridData;
  gridId: string;
  offsetPacking: boolean;
  openfarm_slug?: string;
  itemName: string;
  radius?: number;
  z?: number;
  meta?: Record<string, string | undefined>;
  designer?: DesignerState | ThreeDDesignerState;
}

interface GridInputPropsBase {
  grid: PlantGridData;
  xy_swap: boolean;
  onChange(key: PlantGridKey, value: number): void;
}

export interface GridInputProps extends GridInputPropsBase {
  disabled: boolean;
  botPosition: BotPosition;
  onUseCurrentPosition(position: Record<"x" | "y", number>): void;
  itemType: "points" | "plants";
}

export interface InputCellProps extends GridInputPropsBase {
  gridKey: PlantGridKey;
  itemType: "points" | "plants";
  disabled?: boolean;
}
