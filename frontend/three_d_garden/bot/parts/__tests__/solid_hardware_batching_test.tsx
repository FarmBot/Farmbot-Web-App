import React from "react";
import { render } from "@testing-library/react";
import * as THREE from "three";
import {
  createRenderer,
  unmountRenderer,
} from "../../../../__test_support__/test_renderer";
import {
  GantryCornerBracketMaterial,
  MountedIdlerPulleyMaterial,
  PartName,
  SeedTroughHolderMaterial,
} from "../../../constants";
import {
  mountedIdlerPulleyGeometry,
  MountedIdlerPulleyFull,
  MountedIdlerPulleyModel,
} from "../mounted_idler_pulley";
import {
  RightGantryCornerBracketFull,
  RightGantryCornerBracketModel,
  rightGantryCornerBracketGeometry,
} from "../gantry_corner_bracket";
import {
  SeedTroughHolderFull,
  SeedTroughHolderModel,
} from "../seed_trough_holder";

const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));

const material = (color: THREE.ColorRepresentation) =>
  new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide });

describe("solid FarmBot hardware batching", () => {
  it("batches a mounted idler pulley into one colored mesh", () => {
    const model = {
      nodes: {
        [PartName.mountedIdlerPulleyMount]: mesh(),
        [PartName.mountedIdlerPulleyLocknut]: mesh(),
        [PartName.mountedIdlerPulleyShim]: mesh(),
        [PartName.mountedIdlerPulleyBearing]: mesh(),
      },
      materials: {
        [MountedIdlerPulleyMaterial.mount]: material("gray"),
        [MountedIdlerPulleyMaterial.locknut]: material("silver"),
        [MountedIdlerPulleyMaterial.shim]: material("white"),
        [MountedIdlerPulleyMaterial.bearing]: material("black"),
      },
    } as unknown as MountedIdlerPulleyFull;

    const geometry = mountedIdlerPulleyGeometry(model);
    const { container } = render(<MountedIdlerPulleyModel model={model} />);

    expect(geometry?.getAttribute("color").count).toEqual(144);
    expect(mountedIdlerPulleyGeometry(model)).toBe(geometry);
    expect(container.querySelectorAll("mesh")).toHaveLength(1);
  });

  it("batches the v1.9 right bracket into one colored mesh", () => {
    const hardware = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.06, 0.0152)
        .translate(-0.0325, 0, 0.0076),
    );
    const model = {
      nodes: {
        [PartName.gantryCornerBracketNutBar]: hardware,
        [PartName.rightBracket]: mesh(),
      },
      materials: {
        [GantryCornerBracketMaterial.hardware]: material("silver"),
        [GantryCornerBracketMaterial.bracket]: material("gray"),
      },
    } as unknown as RightGantryCornerBracketFull;

    const geometry = rightGantryCornerBracketGeometry(model);
    const { container } = render(
      <RightGantryCornerBracketModel model={model} />,
    );

    // Match the hardware bounds after the GLB node transform, in millimeters.
    const positions = geometry!.getAttribute("position");
    const bounds = new THREE.Box3();
    for (let index = 0; index < 36; index++) {
      bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(
        positions, index,
      ));
    }
    expect(bounds.min.x).toBeCloseTo(-30);
    expect(bounds.max.x).toBeCloseTo(30);
    expect(bounds.min.y).toBeCloseTo(-5.6);
    expect(bounds.max.y).toBeCloseTo(9.6);
    expect(bounds.min.z).toBeCloseTo(-120);
    expect(bounds.max.z).toBeCloseTo(-5);
    expect(geometry?.getAttribute("color").count).toEqual(72);
    expect(rightGantryCornerBracketGeometry(model)).toBe(geometry);
    expect(container.querySelectorAll("mesh")).toHaveLength(1);
  });

  it("aligns right bracket hardware when batching is unavailable", () => {
    const hardware = mesh();
    const model = {
      nodes: {
        [PartName.gantryCornerBracketNutBar]: hardware,
        [PartName.rightBracket]: new THREE.Mesh(new THREE.BufferGeometry()),
      },
      materials: {
        [GantryCornerBracketMaterial.hardware]: material("silver"),
        [GantryCornerBracketMaterial.bracket]: material("gray"),
      },
    } as unknown as RightGantryCornerBracketFull;

    expect(rightGantryCornerBracketGeometry(model)).toBeUndefined();
    const wrapper = createRenderer(
      <RightGantryCornerBracketModel model={model} />,
    );
    const hardwareNode = wrapper.root.findAll(node =>
      (node.type as string) == "mesh"
      && node.props.geometry == hardware.geometry)[0];

    expect(hardwareNode.props.position).toEqual([0, -5.6, -30]);
    expect(hardwareNode.props.rotation)
      .toEqual([-Math.PI / 2, 0, -Math.PI / 2]);
    expect(hardwareNode.props.scale).toEqual(1000);
    unmountRenderer(wrapper);
  });

  it("batches and culls the verified-closed seed trough holder", () => {
    const model = {
      nodes: {
        Seed_Trough_Holder_Mount_Plate: mesh(),
        M5_x_10mm_Screw: mesh(),
      },
      materials: {
        [SeedTroughHolderMaterial.zero]: material("gray"),
        [SeedTroughHolderMaterial.one]: material("silver"),
      },
    } as unknown as SeedTroughHolderFull;

    const { container } = render(<SeedTroughHolderModel model={model} />);
    const wrapper = createRenderer(<SeedTroughHolderModel model={model} />);
    const meshNode = wrapper.root.findAll(node =>
      (node.type as string) == "mesh")[0];

    expect(container.querySelectorAll("mesh")).toHaveLength(1);
    expect(meshNode.props.material.side).toEqual(THREE.FrontSide);
    unmountRenderer(wrapper);
  });
});
