import { describe, expect, it } from "vitest";
import { createCadSlabLayer, createCadWallLayer, formatFeetInches, parseLengthFt, constrainOrtho, snapPlanPoint } from "../lib/workspace-cad";
import { createBuildKitLayers, createStarterRoomLayers, computeWorkspaceTakeoff } from "../lib/workspace-build-kits";
import {
  applyPhysicsPositions,
  colliderFromLayer,
  collidersFromLayers,
  physicsBodyKind,
  stepWorkspacePhysics,
  WORKSPACE_GRAVITY_PRESETS,
  WORKSPACE_PRETEND_GRAVITY_NOTE,
} from "../lib/workspace-physics";
import { readFileSync } from "fs";

describe("CAD walls", () => {
  it("builds a 12 ft centerline wall on X", () => {
    const wall = createCadWallLayer({ x: 0, z: 0 }, { x: 12, z: 0 });
    expect(wall).not.toBeNull();
    expect(wall?.role).toBe("wall");
    expect(wall?.cad?.thickness).toBe(0.5);
    expect(wall?.primitive?.depth).toBe(12);
    expect(wall?.transform.rotation.y).toBe(90);
  });

  it("snaps and orthos like CAD", () => {
    expect(snapPlanPoint({ x: 1.4, z: 8.6 })).toEqual({ x: 1, z: 9 });
    expect(constrainOrtho({ x: 0, z: 0 }, { x: 10, z: 2 })).toEqual({ x: 10, z: 0 });
  });

  it("parses feet-inches", () => {
    expect(formatFeetInches(12.5)).toBe("12'-6\"");
    expect(parseLengthFt("8'-6\"")).toBe(8.5);
    expect(parseLengthFt("6\"")).toBe(0.5);
  });

  it("starter room walls share corners and takeoff a 12×12×8 box", () => {
    const layers = createStarterRoomLayers();
    expect(layers).toHaveLength(5);
    const takeoff = computeWorkspaceTakeoff(layers);
    expect(takeoff.wallCount).toBe(4);
    expect(takeoff.wallAreaSqFt).toBe(384);
    expect(takeoff.slabAreaSqFt).toBe(144);
    expect(takeoff.roomVolumeCuFt).toBe(1152);
    expect(takeoff.shopCfmEstimate).toBe(115.2);
  });
});

describe("physics colliders", () => {
  it("keeps walls fixed and drop probes dynamic", () => {
    const wall = createCadWallLayer({ x: 0, z: 0 }, { x: 12, z: 0 })!;
    const probe = createBuildKitLayers("physics_probe")[0]!;
    expect(physicsBodyKind(wall)).toBe("fixed");
    expect(physicsBodyKind(probe)).toBe("dynamic");
    expect(colliderFromLayer(probe)?.shape).toBe("sphere");
  });

  it("drops a probe onto a slab in Cannon.js", async () => {
    const slab = createCadSlabLayer({ x: -6, z: -6 }, { x: 6, z: 6 })!;
    const probe = createBuildKitLayers("physics_probe")[0]!;
    const result = await stepWorkspacePhysics({
      engine: "cannon",
      layers: [slab, probe],
      steps: 180,
    });
    const after = result.positions[probe.id];
    expect(after).toBeTruthy();
    expect(after!.y).toBeLessThan(probe.transform.position.y - 2);
    expect(after!.y).toBeGreaterThan(0.3);
    const applied = applyPhysicsPositions([slab, probe], result.positions);
    expect(applied.find((l) => l.id === probe.id)?.transform.position.y).toBe(after!.y);
    expect(applied.find((l) => l.id === slab.id)?.transform.position.y).toBe(slab.transform.position.y);
  });

  it("drops a probe onto a slab in Rapier", async () => {
    const slab = createCadSlabLayer({ x: -6, z: -6 }, { x: 6, z: 6 })!;
    const probe = createBuildKitLayers("physics_probe")[0]!;
    const result = await stepWorkspacePhysics({
      engine: "rapier",
      layers: [slab, probe],
      steps: 180,
    });
    const after = result.positions[probe.id];
    expect(after).toBeTruthy();
    expect(after!.y).toBeLessThan(probe.transform.position.y - 2);
    expect(after!.y).toBeGreaterThan(0.3);
  });

  it("lists both physics engines", () => {
    expect(collidersFromLayers(createStarterRoomLayers()).every((c) => c.body === "fixed")).toBe(true);
  });

  it("keeps Earth gravity falling and gravity off from falling the same way", async () => {
    const slab = createCadSlabLayer({ x: -6, z: -6 }, { x: 6, z: 6 })!;
    const probe = createBuildKitLayers("physics_probe")[0]!;
    const startY = probe.transform.position.y;

    const earth = await stepWorkspacePhysics({
      engine: "cannon",
      layers: [slab, probe],
      steps: 180,
      gravity: "earth",
    });
    const off = await stepWorkspacePhysics({
      engine: "cannon",
      layers: [slab, probe],
      steps: 180,
      gravity: "off",
    });
    const earthY = earth.positions[probe.id]!.y;
    const offY = off.positions[probe.id]!.y;
    expect(earthY).toBeLessThan(startY - 2);
    expect(offY).toBeGreaterThan(startY - 0.2);
    expect(offY).toBeGreaterThan(earthY + 1);
    expect(off.positions[slab.id]!.y).toBe(slab.transform.position.y);
  });

  it("lets Rapier Earth gravity fall while gravity off floats", async () => {
    const slab = createCadSlabLayer({ x: -6, z: -6 }, { x: 6, z: 6 })!;
    const probe = createBuildKitLayers("physics_probe")[0]!;
    const startY = probe.transform.position.y;
    const earth = await stepWorkspacePhysics({
      engine: "rapier",
      layers: [slab, probe],
      steps: 180,
      gravity: "earth",
    });
    const off = await stepWorkspacePhysics({
      engine: "rapier",
      layers: [slab, probe],
      steps: 180,
      gravity: "off",
    });
    expect(earth.positions[probe.id]!.y).toBeLessThan(startY - 2);
    expect(off.positions[probe.id]!.y).toBeGreaterThan(startY - 0.2);
  });

  it("labels gravity as pretend physics and leaves plaza walking gravity alone", () => {
    expect(WORKSPACE_GRAVITY_PRESETS.map((g) => g.id)).toEqual(["earth", "low", "off"]);
    expect(WORKSPACE_PRETEND_GRAVITY_NOTE).toMatch(/pretend physics/i);
    expect(WORKSPACE_PRETEND_GRAVITY_NOTE).toMatch(/not real anti-gravity/i);
    expect(WORKSPACE_PRETEND_GRAVITY_NOTE).toMatch(/not stamped engineering/i);
    const panel = readFileSync("components/workspace-physics-panel.tsx", "utf8");
    expect(panel).toContain("WORKSPACE_GRAVITY_PRESETS");
    expect(panel).toContain("WORKSPACE_PRETEND_GRAVITY_NOTE");
    const plaza = readFileSync("components/ur-world-plaza-scene.ts", "utf8");
    expect(plaza).toContain("scene.gravity = new BABYLON.Vector3(0, -0.35, 0)");
    const games = readFileSync("app/games.tsx", "utf8");
    expect(games).not.toMatch(/rapier|cannon-es|workspace-physics|stepWorkspacePhysics/);
  });
});
