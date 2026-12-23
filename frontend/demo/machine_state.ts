import type { TaggedDevice, TaggedTool, TaggedUser } from "farmbot";
import type { XyzNumber } from "./lua_runner/interfaces";
import type { BotLocationData } from "../devices/interfaces";

export const isDemoUser = (email?: string) => !!email?.endsWith("@farmbot.guest");

const cacheKey = (id: number) => "demoMachine:" + id;

interface DemoMachine {
  position: XyzNumber;
  mountedToolId: number;
}

export const saveDemoMachine = (
  device: Pick<TaggedDevice["body"], "id" | "mounted_tool_id">,
  position: BotLocationData["position"],
) => {
  try {
    if (!device.id || !localStorage.getItem("session")) { return; }
    localStorage.setItem(cacheKey(device.id), JSON.stringify({
      position,
      mountedToolId: device.mounted_tool_id || 0,
    }));
  } catch { /* Storage may be disabled or full. */ }
};

const readDemoMachine = (id: number): DemoMachine | undefined => {
  try {
    const json = localStorage.getItem(cacheKey(id));
    return json ? JSON.parse(json) : undefined;
  } catch { return; }
};

export interface MachineResources {
  User: TaggedUser["body"][];
  Device: TaggedDevice["body"];
  Tool?: TaggedTool["body"][];
}

export const restoreDemoMachine = ({ User, Device, Tool }: MachineResources) => {
  if (!Device.id || !isDemoUser(User[0]?.email)) { return; }
  const saved = readDemoMachine(Device.id);
  if (!saved) { return; }

  const { mountedToolId: id, position } = saved;
  if (id === 0 || (id > 0 && Tool?.some(tool => tool.id === id))) {
    Device.mounted_tool_id = id || undefined;
  }
  if (!position) { return; }
  const { x, y, z } = position;
  if ([x, y, z].every(Number.isFinite)) { return { x, y, z }; }
};
