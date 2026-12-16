import * as THREE from 'three';
import type { GrateType } from '$lib/boiler-design';
import { FLOW_LEGEND, SECTION_COLORS, type FlowKind } from './legend';
export { FLOW_LEGEND, SECTION_COLORS, type FlowKind };

const FLOW_COLOR: Record<FlowKind, string> = Object.fromEntries(
    FLOW_LEGEND.map((f) => [f.kind, f.color])
) as Record<FlowKind, string>;

export type SceneLabel = {
    id: string;
    text: string;
    unitId: string;
    section: string | null;
    anchor: THREE.Vector3;
    small?: boolean;
    lift?: number;
    primary?: boolean;
    below?: boolean;
};

export type SceneUnit = {
    id: string;
    section: string | null;
    object: THREE.Object3D;
    focus?: boolean;
};

export type ClipMode = 'front' | 'top';

export type BuiltScene = {
    root: THREE.Group;
    pickables: THREE.Mesh[];
    units: Map<string, SceneUnit>;
    labels: SceneLabel[];
    fireLight: THREE.PointLight;
    bounds: THREE.Box3;
    setHighlight: (sections: Set<string>, strong: Set<string>) => void;
    unitBounds: (unitId: string) => THREE.Box3;
    sectionBounds: (key: string) => THREE.Box3;
    setFlowVisible: (kind: FlowKind, on: boolean) => void;
    setClip: (mode: ClipMode, t: number) => void;
    isVisiblePoint: (p: THREE.Vector3) => boolean;
    setSectionBoxes: (on: boolean, selected: string | null) => void;
    setSeeThrough: (on: boolean) => void;
    setTheme: (dark: boolean) => void;
    update: (time: number, dt: number, pixelScale: number) => void;
    dispose: () => void;
};

type XY = { x: number; y: number };
type Pt = [number, number, number];

/** Round collector with a cone (fixed, water cooled and reciprocating grates). */
type CycloneCollector = {
    kind: 'cyclone';
    x: number;
    r: number;
    /** top of the body (the top beam of the frame) */
    yTop: number;
    /** top of the hood that sits on the body */
    hoodTop: number;
    /** bottom of the body, where the cone starts */
    yBody: number;
    /** other frame beams across the body */
    beams: number[];
    /** bottom of the cone */
    yCone: number;
    /** sideways offset of the cone outlet (the drawings pull it to the left) */
    coneShift: number;
    /** x of the left and right frame columns */
    frame: [number, number];
    /** lowest frame beam; the bracing runs between it and yBody */
    yBrace: number;
    brace: 'x' | 'single';
    /** the cyclone tubes drawn on the front of the body: cones (fixed) or rows of ovals (reciprocating) */
    tubes: 'cones' | 'ovals';
    tubeTop: number;
    tubeBot: number;
    /** top and bottom of the green rotary valve under the cone */
    valve: [number, number];
    /** height of the gas inlet from the boiler, on the right of the body */
    inletY: number;
};

/** Square multicyclone collector with a single hopper (vibrating grate). */
type BoxCollector = {
    kind: 'box';
    x: number;
    w: number;
    d: number;
    yTop: number;
    hoodTop: number;
    yBody: number;
    yCone: number;
    beams: number[];
    /** frame beam under the hopper */
    yFoot: number;
    frame: [number, number];
    /** the row of cyclone tubes drawn on the front of the lower chamber */
    tubeTop: number;
    tubeBot: number;
    /** inspection door on the hopper */
    door: { y: number; w: number; h: number };
    valve: [number, number];
    inletY: number;
};

/** Bank ash hopper: top and bottom edges (x), bottom height, and the outlet below it. */
type Hopper = {
    top: [number, number];
    bot: [number, number];
    yBot: number;
    /** front-to-back size of the bottom opening */
    dBot: number;
    /** reciprocating: a round neck with a rounded end hangs below the hopper */
    neck?: { r: number; y: number };
    /** vibrating: a short outlet stub */
    stub?: number;
};

type Fuel = {
    x: number;
    yTop: number;
    /**
     * box: green rotary feeder (fixed). funnel: green flared inlet (reciprocating).
     * hopper: green feeder, ribbed hopper and cone (vibrating). yBot is where the red chute starts.
     */
    feeder: { kind: 'box' | 'funnel' | 'hopper'; yBot: number; w: number; yRib?: number };
    /** radius of the red chute */
    r: number;
    /** the chute runs straight down to here, then angles down to the knee */
    yBend: number;
    knee: XY;
    /** height where the spout enters the front wall */
    yIn: number;
};

type GrateEnd =
    | {
          /** reciprocating: grate-end housing with cooling pipes, tank and drive motor */
          kind: 'housing';
          x1: number;
          yTop: number;
          tank: { x: number; yTop: number; r: number };
          motor: { x: number; y: number; r: number };
          /** pipes leave the front wall between y0 and y1, run out to x and down to y */
          pipes: { y0: number; y1: number; x: number; y: number };
      }
    | {
          /** vibrating: sloping plate over the ash chute, brick column, submerged ash conveyor inlet */
          kind: 'chute';
          plate: { y0: number; x1: number; y1: number };
          column: [number, number];
          conveyor: { x0: number; x1: number; yTop: number };
          pipes: { y0: number; y1: number; x: number; y: number };
      };

type Layout = {
    /** top: top of the stack (the cap sits on it); door.dx: door offset from the stack's centre */
    chimney: { x: number; r: number; top: number; cap: { r: number; h: number }; base: { r: number; h: number }; door: { dx: number; y: number; w: number; h: number } };
    /** fixed grates: the ladder on the left of the chimney climbs to a railed platform */
    ladder?: { y: number; w: number; strut: number };
    idFan: { x: number; y: number; r: number };
    /** belt-driven motor beside the ID fan, seen end-on */
    idMotor: { x: number; y: number; r: number };
    /**
     * ID fan outlet -> chimney, all on the level bottom edge yLo: the fan's outlet (outLen long,
     * hOut tall), a straight piece (straight long, hFan tall), then a transition that widens
     * to the chimney (hStack tall).
     */
    stackDuct: { yLo: number; hOut: number; outLen: number; hFan: number; hStack: number; straight: number };
    /** duct from the collector outlet (left side of the collector) over and down into the ID fan */
    fanDuct: { kind: 'round'; y: number; r: number } | { kind: 'square'; y: number; h: number; w: number; bands: number[] };
    collector: CycloneCollector | BoxCollector;
    /**
     * yBank: underside of the generating bank; yTop: its roof. The furnace runs from yFurn up to
     * a roof at y1 over xMid and y1R over the front wall (x1).
     */
    boiler: { x0: number; xMid: number; x1: number; yBank: number; yTop: number; y1: number; y1R: number; yFurn: number; depth: number };
    /** brick walls drawn round the bottom of the furnace: [x0, x1, top] */
    bricks?: { left?: [number, number, number]; front?: [number, number, number] };
    /** roof lugs (the little T shapes on the furnace roof) */
    lugs: number[];
    steamDrum: { x: number; y: number; r: number };
    waterDrum: { x: number; y: number; r: number };
    /**
     * elbow: up from the drum, then along to a stop valve (at x = valve).
     * header: an inverted U from the drum down onto a steam main running along the roof.
     */
    steamOut: { kind: 'elbow'; up: number; run: number; valve: number } | { kind: 'header'; up: number; run: number; headerY: number; headerEnd: number };
    hoppers: Hopper[];
    /** columns under the bank */
    legs: { x: number; w: number; top: number; grey?: boolean }[];
    /** top of the grate bars at its left (x0, y0) and right (x1, y1) ends */
    grate: { x0: number; y0: number; x1: number; y1: number };
    /** ash pits standing on the floor under the grate (h = height of their rim) */
    ashPits: { x: number; w: number; h: number }[];
    /** fixed grates: the furnace stands on a foundation with the ash pit sunk into it */
    sunkenPit?: { x0: number; x1: number; xb0: number; xb1: number; depth: number };
    fuel: Fuel;
    /** fixed grates: the blue water pipes on the front wall above the brickwork */
    frontPipe?: { yTop: number; yBot: number; out: number };
    vgMotor?: { x: number; y: number; r: number };
    hydraulic?: { x: number; y: number; r: number; len: number };
    /** water pipes from the water drum down to the grate */
    feedPipes?: boolean;
    /** the equipment under the fuel supply, outside the front wall */
    grateEnd?: GrateEnd;
};

// fixed grate drawing: 48 px per unit
const FIXED: Layout = {
    chimney: { x: -16.06, r: 0.9, top: 12.69, cap: { r: 1.02, h: 0.1 }, base: { r: 1.06, h: 0.15 }, door: { dx: 0, y: 1.12, w: 0.92, h: 1.25 } },
    ladder: { y: 7.33, w: 1.33, strut: 6.4 },
    idFan: { x: -11.31, y: 2.54, r: 1.31 },
    idMotor: { x: -9.79, y: 0.62, r: 0.46 },
    stackDuct: { yLo: 1.15, hOut: 1.56, outLen: 0.56, hFan: 1.88, hStack: 2.92, straight: 0.88 },
    fanDuct: { kind: 'round', y: 9.9, r: 0.72 },
    collector: {
        kind: 'cyclone', x: -6.85, r: 1.29, yTop: 10.79, hoodTop: 12.21, yBody: 7.52, beams: [], yCone: 3.29, coneShift: -0.77,
        frame: [-8.35, -5.44], yBrace: 4.33, brace: 'x', tubes: 'cones', tubeTop: 9.4, tubeBot: 7.75, valve: [3.15, 1.88], inletY: 10.0
    },
    boiler: { x0: -5.44, xMid: -0.04, x1: 5.02, yBank: 3.38, yTop: 12.29, y1: 12.96, y1R: 12.96, yFurn: 0.55, depth: 5 },
    bricks: { left: [-0.62, 0.17, 3.17], front: [4.5, 5.33, 6.08] },
    lugs: [-0.1, 1.94, 4.06],
    steamDrum: { x: -2.71, y: 12.1, r: 1.0 },
    waterDrum: { x: -2.71, y: 3.23, r: 0.81 },
    steamOut: { kind: 'elbow', up: 1.5, run: 1.4, valve: -1.67 },
    hoppers: [
        { top: [-5.17, -3.58], bot: [-4.17, -3.56], yBot: 1.12, dBot: 1.2 },
        { top: [-1.86, -0.64], bot: [-1.86, -1.31], yBot: 1.12, dBot: 1.2 }
    ],
    legs: [
        { x: -5.31, w: 0.62, top: 2.79 },
        { x: -2.71, w: 0.75, top: 2.44 },
        { x: -0.79, w: 0.29, top: 2.79 }
    ],
    grate: { x0: 0.33, y0: 1.5, x1: 4.42, y1: 1.5 },
    ashPits: [],
    sunkenPit: { x0: 0.42, x1: 4.42, xb0: 0.85, xb1: 2.79, depth: 0.5 },
    fuel: { x: 6.83, yTop: 9.69, feeder: { kind: 'box', yBot: 8.94, w: 0.92 }, r: 0.46, yBend: 5.25, knee: { x: 6.04, y: 3.58 }, yIn: 3.23 },
    frontPipe: { yTop: 8.65, yBot: 6.42, out: 5.62 }
};

const LAYOUTS: Record<GrateType, Layout> = {
    fixed: FIXED,
    // same plant as the fixed grate; only the grate itself differs (water tubes under the bars)
    fixed_water_cooled: FIXED,
    // reciprocating grate drawing: 57 px per unit
    reciprocating: {
        chimney: { x: -13.89, r: 0.88, top: 14.04, cap: { r: 0.96, h: 0.19 }, base: { r: 1.32, h: 0.25 }, door: { dx: -0.23, y: 1.11, w: 0.98, h: 1.16 } },
        idFan: { x: -9.25, y: 2.05, r: 1.4 },
        idMotor: { x: -7.46, y: 0.32, r: 0.32 },
        stackDuct: { yLo: 0.25, hOut: 1.84, outLen: 0.42, hFan: 1.95, hStack: 3.7, straight: 0.93 },
        fanDuct: { kind: 'round', y: 10.82, r: 0.62 },
        collector: {
            kind: 'cyclone', x: -5.3, r: 1.05, yTop: 12.0, hoodTop: 13.16, yBody: 7.89, beams: [8.84], yCone: 4.68, coneShift: -0.4,
            frame: [-6.49, -4.16], yBrace: 4.82, brace: 'single', tubes: 'ovals', tubeTop: 10.53, tubeBot: 9.0, valve: [4.47, 3.3], inletY: 11.2
        },
        boiler: { x0: -4.18, xMid: 0.09, x1: 4.07, yBank: 5.05, yTop: 13.16, y1: 13.42, y1R: 12.93, yFurn: 0.74, depth: 5 },
        lugs: [],
        steamDrum: { x: -2.16, y: 13.23, r: 0.67 },
        waterDrum: { x: -2.16, y: 5.19, r: 0.54 },
        steamOut: { kind: 'header', up: 0.7, run: 1.42, headerY: 13.96, headerEnd: 1.05 },
        hoppers: [
            { top: [-3.84, -2.74], bot: [-3.44, -2.96], yBot: 4.11, dBot: 0.48, neck: { r: 0.17, y: 3.19 } },
            { top: [-1.58, -0.21], bot: [-1.21, -0.74], yBot: 4.11, dBot: 0.48, neck: { r: 0.17, y: 3.19 } }
        ],
        legs: [
            { x: -3.98, w: 0.42, top: 4.51, grey: true },
            { x: -2.19, w: 0.35, top: 4.6, grey: true }
        ],
        grate: { x0: -0.25, y0: 2.09, x1: 3.92, y1: 1.2 },
        ashPits: [
            { x: 0.44, w: 1.28, h: 0.67 },
            { x: 1.84, w: 1.28, h: 0.67 },
            { x: 3.26, w: 1.28, h: 0.67 }
        ],
        fuel: { x: 5.46, yTop: 8.7, feeder: { kind: 'funnel', yBot: 8.16, w: 0.88 }, r: 0.33, yBend: 6.14, knee: { x: 4.82, y: 4.88 }, yIn: 4.25 },
        hydraulic: { x: -1.12, y: 1.11, r: 0.37, len: 1.56 },
        feedPipes: true,
        grateEnd: {
            kind: 'housing', x1: 5.16, yTop: 2.63,
            tank: { x: 5.19, yTop: 1.47, r: 0.24 },
            motor: { x: 4.54, y: 0.33, r: 0.3 },
            pipes: { y0: 4.11, y1: 3.16, x: 5.96, y: 2.09 }
        }
    },
    // vibrating grate drawing: 50 px per unit
    vibrating: {
        chimney: { x: -15.86, r: 1.0, top: 14.78, cap: { r: 1.08, h: 0.18 }, base: { r: 1.26, h: 0.24 }, door: { dx: -0.24, y: 1.14, w: 0.92, h: 1.08 } },
        idFan: { x: -11.46, y: 2.24, r: 1.44 },
        idMotor: { x: -8.68, y: 0.6, r: 0.3 },
        stackDuct: { yLo: 0.24, hOut: 2.0, outLen: 0.26, hFan: 3.18, hStack: 4.04, straight: 0.96 },
        fanDuct: { kind: 'square', y: 7.18, h: 1.54, w: 2.0, bands: [6.14, 4.5] },
        collector: {
            kind: 'box', x: -5.36, w: 2.78, d: 3.0, yTop: 12.82, hoodTop: 14.0, yBody: 4.74, yCone: 2.44, beams: [10.3, 8.3, 7.7],
            yFoot: 2.0, frame: [-6.86, -3.86], tubeTop: 6.9, tubeBot: 5.56, door: { y: 3.18, w: 0.74, h: 0.62 }, valve: [2.44, 2.08], inletY: 11.4
        },
        boiler: { x0: -3.9, xMid: 0.0, x1: 5.18, yBank: 4.78, yTop: 13.92, y1: 14.38, y1R: 14.38, yFurn: 0.98, depth: 5 },
        lugs: [2.72],
        steamDrum: { x: -2.0, y: 13.9, r: 0.7 },
        waterDrum: { x: -2.0, y: 5.18, r: 0.52 },
        steamOut: { kind: 'elbow', up: 0.68, run: 1.0, valve: -1.25 },
        hoppers: [
            { top: [-3.44, -2.42], bot: [-3.08, -2.78], yBot: 3.92, dBot: 0.3, stub: 0.3 },
            { top: [-1.48, -0.34], bot: [-1.06, -0.76], yBot: 3.92, dBot: 0.3, stub: 0.3 }
        ],
        legs: [
            { x: -3.82, w: 0.28, top: 4.6 },
            { x: -2.04, w: 0.28, top: 4.6 },
            { x: -1.58, w: 0.22, top: 4.6 }
        ],
        grate: { x0: -0.9, y0: 2.66, x1: 5.62, y1: 2.22 },
        ashPits: [
            { x: 0.62, w: 1.26, h: 0.9 },
            { x: 2.22, w: 1.34, h: 0.9 },
            { x: 4.04, w: 1.26, h: 0.9 }
        ],
        fuel: { x: 6.58, yTop: 10.74, feeder: { kind: 'hopper', yBot: 8.16, w: 0.88, yRib: 9.92 }, r: 0.44, yBend: 5.98, knee: { x: 5.82, y: 5.18 }, yIn: 4.38 },
        vgMotor: { x: -1.22, y: 1.64, r: 0.3 },
        feedPipes: true,
        grateEnd: {
            kind: 'chute',
            plate: { y0: 3.34, x1: 6.5, y1: 2.9 },
            column: [6.36, 6.8],
            conveyor: { x0: 5.62, x1: 6.5, yTop: 1.12 },
            pipes: { y0: 4.52, y1: 3.48, x: 6.88, y: 2.68 }
        }
    }
};

const C = {
    steel: '#c3c9d1',
    steelDark: '#7d8690',
    green: '#6cc03a',
    greenDark: '#3f8a1f',
    frame: '#7a2a1d',
    casing: '#e39a3a',
    brick: '#a9472b',
    red: '#e2382f',
    blue: '#2f8fe0',
    iron: '#3b3e44',
    drum: '#bfd3e6',
    duct: '#cfd5dc',
    chute: '#7a2b22'
};

function std(color: string, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.3, ...o });
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
}

/** Vertical cylinder with its base on y = 0. */
function cylY(r: number, h: number, mat: THREE.Material, seg = 32, rTop = r): THREE.Mesh {
    const g = new THREE.CylinderGeometry(rTop, r, h, seg);
    g.translate(0, h / 2, 0);
    return mesh(g, mat);
}

/** Cylinder whose axis runs along z, centred on the origin. */
function cylZ(r: number, len: number, mat: THREE.Material, seg = 32): THREE.Mesh {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.rotateX(Math.PI / 2);
    return mesh(g, mat);
}

/** Cylinder whose axis runs along x, centred on the origin. */
function cylX(r: number, len: number, mat: THREE.Material, seg = 24): THREE.Mesh {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.rotateZ(Math.PI / 2);
    return mesh(g, mat);
}

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
    return mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function at<T extends THREE.Object3D>(o: T, x: number, y: number, z = 0): T {
    o.position.set(x, y, z);
    return o;
}

const V = (p: Pt) => new THREE.Vector3(p[0], p[1], p[2]);

/** Polyline with rounded corners - used for ducts, pipes and flow paths. */
function elbowPath(points: Pt[], radius = 0.6): THREE.CurvePath<THREE.Vector3> {
    const path = new THREE.CurvePath<THREE.Vector3>();
    const pts = points.map(V);
    let cursor = pts[0].clone();
    for (let i = 1; i < pts.length; i++) {
        const cur = pts[i];
        if (i === pts.length - 1) {
            if (cursor.distanceTo(cur) > 1e-4) path.add(new THREE.LineCurve3(cursor.clone(), cur.clone()));
            break;
        }
        const next = pts[i + 1];
        const dIn = cur.clone().sub(pts[i - 1]);
        const dOut = next.clone().sub(cur);
        const r = Math.min(radius, dIn.length() / 2, dOut.length() / 2);
        const a = cur.clone().sub(dIn.normalize().multiplyScalar(r));
        const b = cur.clone().add(dOut.normalize().multiplyScalar(r));
        if (cursor.distanceTo(a) > 1e-4) path.add(new THREE.LineCurve3(cursor.clone(), a));
        path.add(new THREE.QuadraticBezierCurve3(a.clone(), cur.clone(), b.clone()));
        cursor = b;
    }
    return path;
}

function pipe(points: Pt[], r: number, mat: THREE.Material, corner = 0.6, segs = 0): THREE.Mesh {
    const curve = elbowPath(points, corner);
    const len = curve.getLength();
    const g = new THREE.TubeGeometry(curve, segs || Math.max(16, Math.round(len * 6)), r, 18, false);
    return mesh(g, mat);
}

function smoothTube(points: Pt[], r: number, mat: THREE.Material, radial = 10): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(points.map(V), false, 'centripetal');
    const g = new THREE.TubeGeometry(curve, 64, r, radial, false);
    return mesh(g, mat, false);
}

/**
 * Open-ended solid through a series of closed rings (each with the same number of corners).
 * Every face is turned to point away from the line through the ring centres, so it shades
 * correctly with single-sided materials too.
 */
function shell(rings: THREE.Vector3[][], mat: THREE.Material): THREE.Mesh {
    const centre = (r: THREE.Vector3[]) => r.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / r.length);
    const c0 = centre(rings[0]);
    const axis = centre(rings[rings.length - 1]).sub(c0).normalize();
    const pos: number[] = [];
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const rel = new THREE.Vector3();
    const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
        const n = ab.subVectors(b, a).cross(ac.subVectors(c, a));
        rel.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(c0);
        rel.addScaledVector(axis, -rel.dot(axis));
        if (n.dot(rel) < 0) [b, c] = [c, b];
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    const n = rings[0].length;
    for (let k = 0; k + 1 < rings.length; k++) {
        for (let i = 0; i < n; i++) {
            const a = rings[k][i];
            const b = rings[k][(i + 1) % n];
            const c = rings[k + 1][(i + 1) % n];
            const d = rings[k + 1][i];
            tri(a, b, c);
            tri(a, c, d);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return mesh(geo, mat);
}

/** Rectangular hopper hanging down from y = 0 to y = -h: wide at the top, narrow at the outlet. */
function funnel(wTop: number, wBot: number, h: number, dTop: number, dBot: number, mat: THREE.Material): THREE.Mesh {
    const ring = (w: number, d: number, y: number) => [
        new THREE.Vector3(-w / 2, y, -d / 2),
        new THREE.Vector3(w / 2, y, -d / 2),
        new THREE.Vector3(w / 2, y, d / 2),
        new THREE.Vector3(-w / 2, y, d / 2)
    ];
    return shell([ring(wTop, dTop, 0), ring(wBot, dBot, -h)], mat);
}

/** Rectangular duct between two end faces square to x, each given as [x, centre y, height, depth]. */
function loft(a: [number, number, number, number], b: [number, number, number, number], mat: THREE.Material): THREE.Mesh {
    const ring = ([x, y, h, d]: [number, number, number, number]) => [
        new THREE.Vector3(x, y - h / 2, -d / 2),
        new THREE.Vector3(x, y + h / 2, -d / 2),
        new THREE.Vector3(x, y + h / 2, d / 2),
        new THREE.Vector3(x, y - h / 2, d / 2)
    ];
    return shell([ring(a), ring(b)], mat);
}

/** A flat outline in the x-y plane, extruded `depth` along z and centred on z = 0. */
function prism(points: [number, number][], depth: number, mat: THREE.Material): THREE.Mesh {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth / 2);
    return mesh(geo, mat);
}

/** Open-ended four-sided hopper between a top and a bottom rectangle, each [x0, x1, y, depth] (centred on z = 0). */
function frustum(top: [number, number, number, number], bot: [number, number, number, number], mat: THREE.Material): THREE.Mesh {
    const ring = ([x0, x1, y, d]: [number, number, number, number]) => [
        new THREE.Vector3(x0, y, -d / 2),
        new THREE.Vector3(x1, y, -d / 2),
        new THREE.Vector3(x1, y, d / 2),
        new THREE.Vector3(x0, y, d / 2)
    ];
    return shell([ring(top), ring(bot)], mat);
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (ctx) draw(ctx);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function brickTexture(): THREE.CanvasTexture {
    const t = canvasTexture(256, 256, (ctx) => {
        ctx.fillStyle = '#7d3020';
        ctx.fillRect(0, 0, 256, 256);
        const bw = 64;
        const bh = 24;
        for (let row = 0; row < 256 / bh + 1; row++) {
            const off = row % 2 ? bw / 2 : 0;
            for (let col = -1; col < 256 / bw + 1; col++) {
                const shade = 150 + Math.floor(Math.random() * 40);
                ctx.fillStyle = `rgb(${shade + 20}, ${Math.floor(shade * 0.45)}, ${Math.floor(shade * 0.3)})`;
                ctx.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
            }
        }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

function dotTexture(soft = false): THREE.CanvasTexture {
    return canvasTexture(64, 64, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        if (soft) {
            g.addColorStop(0, 'rgba(255,255,255,1)');
            g.addColorStop(0.4, 'rgba(255,255,255,0.55)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
        } else {
            g.addColorStop(0, 'rgba(255,255,255,1)');
            g.addColorStop(0.35, 'rgba(255,255,255,0.9)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
        }
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
    });
}

/** Lumpy, soft-edged puff for smoke and steam (white, so it can be tinted). */
function cloudTexture(): THREE.CanvasTexture {
    return canvasTexture(128, 128, (ctx) => {
        for (let i = 0; i < 18; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = Math.random() * 26;
            const x = 64 + Math.cos(a) * d;
            const y = 64 + Math.sin(a) * d;
            const r = 22 + Math.random() * 20;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            const v = 215 + Math.floor(Math.random() * 40);
            g.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
            g.addColorStop(0.6, `rgba(${v},${v},${v},0.22)`);
            g.addColorStop(1, `rgba(${v},${v},${v},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, 128, 128);
        }
        // fade the square's edges so rotated puffs never show a corner
        ctx.globalCompositeOperation = 'destination-in';
        const m = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
        m.addColorStop(0, 'rgba(0,0,0,1)');
        m.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = m;
        ctx.fillRect(0, 0, 128, 128);
    });
}

/** Coal bed for the top of the grate, in shades of grey. */
function emberTexture(): THREE.CanvasTexture {
    const t = canvasTexture(512, 256, (ctx) => {
        ctx.fillStyle = '#1c1d1f';
        ctx.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 1400; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 256;
            const r = 3 + Math.random() * 9;
            const hot = Math.random();
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            const c = hot > 0.8 ? '206,209,213' : hot > 0.45 ? '146,150,156' : '92,95,100';
            g.addColorStop(0, `rgba(${c},${0.55 + hot * 0.45})`);
            g.addColorStop(1, `rgba(${c},0)`);
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

class Particles {
    readonly points: THREE.Points;
    readonly pos: Float32Array;
    readonly col: Float32Array;
    readonly size: Float32Array;
    readonly alpha: Float32Array;
    readonly rot: Float32Array;
    private readonly geo: THREE.BufferGeometry;
    private readonly mat: THREE.ShaderMaterial;

    constructor(readonly count: number, map: THREE.Texture, additive: boolean) {
        this.pos = new Float32Array(count * 3);
        this.col = new Float32Array(count * 3);
        this.size = new Float32Array(count);
        this.alpha = new Float32Array(count);
        this.rot = new Float32Array(count);
        this.geo = new THREE.BufferGeometry();
        this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
        this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
        this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
        this.geo.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1));
        this.mat = new THREE.ShaderMaterial({
            uniforms: { uMap: { value: map }, uScale: { value: 300 } },
            vertexShader: `
                attribute vec3 aColor;
                attribute float aSize;
                attribute float aAlpha;
                attribute float aRot;
                uniform float uScale;
                varying vec3 vColor;
                varying float vAlpha;
                varying float vRot;
                void main() {
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    gl_PointSize = aSize * uScale / max(0.001, -mv.z);
                    gl_Position = projectionMatrix * mv;
                    vColor = aColor;
                    vAlpha = aAlpha;
                    vRot = aRot;
                }`,
            fragmentShader: `
                uniform sampler2D uMap;
                varying vec3 vColor;
                varying float vAlpha;
                varying float vRot;
                void main() {
                    vec2 uv = gl_PointCoord - 0.5;
                    float c = cos(vRot);
                    float s = sin(vRot);
                    uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y) + 0.5;
                    vec4 t = texture2D(uMap, uv);
                    if (t.a * vAlpha < 0.01) discard;
                    gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
                }`,
            transparent: true,
            depthWrite: false,
            blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        this.points = new THREE.Points(this.geo, this.mat);
        this.points.frustumCulled = false;
        this.points.renderOrder = additive ? 3 : 2;
    }

    setAdditive(on: boolean) {
        this.mat.blending = on ? THREE.AdditiveBlending : THREE.NormalBlending;
        this.mat.needsUpdate = true;
    }

    set(i: number, p: THREE.Vector3, c: THREE.Color, size: number, alpha: number, rot = 0) {
        this.rot[i] = rot;
        this.pos[i * 3] = p.x;
        this.pos[i * 3 + 1] = p.y;
        this.pos[i * 3 + 2] = p.z;
        this.col[i * 3] = c.r;
        this.col[i * 3 + 1] = c.g;
        this.col[i * 3 + 2] = c.b;
        this.size[i] = size;
        this.alpha[i] = alpha;
    }

    commit(scale: number) {
        this.mat.uniforms.uScale.value = scale;
        (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (this.geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
        (this.geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
        (this.geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
        (this.geo.getAttribute('aRot') as THREE.BufferAttribute).needsUpdate = true;
    }

    hide() {
        this.alpha.fill(0);
        (this.geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    }

    dispose() {
        this.geo.dispose();
        this.mat.dispose();
    }
}

type Stream = {
    kind: FlowKind;
    samples: THREE.Vector3[];
    color: THREE.Color;
    count: number;
    speed: number; // path lengths per second
    size: number;
    offset: number;
    jitter: number;
};

function sampled(curve: THREE.Curve<THREE.Vector3>, n = 160): THREE.Vector3[] {
    return curve.getSpacedPoints(n);
}

function sampleAt(samples: THREE.Vector3[], u: number, out: THREE.Vector3): THREE.Vector3 {
    const f = (((u % 1) + 1) % 1) * (samples.length - 1);
    const i = Math.floor(f);
    const k = f - i;
    const a = samples[i];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    return out.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
}

export function buildBoilerScene(type: GrateType): BuiltScene {
    const L = LAYOUTS[type];
    const root = new THREE.Group();
    root.name = `boiler-${type}`;

    const units = new Map<string, SceneUnit>();
    const labels: SceneLabel[] = [];
    const pickables: THREE.Mesh[] = [];
    const disposables: { dispose: () => void }[] = [];
    const tickers: ((t: number, dt: number) => void)[] = [];
    /** details drawn on the outside of a wall: shown with See-through off, hidden with it on */
    const wallArt: THREE.Object3D[] = [];

    function unit(id: string, section: string | null, focus = true): THREE.Group {
        const g = new THREE.Group();
        g.name = id;
        g.userData.unitId = id;
        g.userData.section = section;
        root.add(g);
        units.set(id, { id, section, object: g, focus });
        return g;
    }

    function label(text: string, unitId: string, x: number, y: number, z = 0, opt: boolean | { small?: boolean; lift?: number; primary?: boolean; below?: boolean } = false) {
        const u = units.get(unitId);
        const o: { small?: boolean; lift?: number; primary?: boolean; below?: boolean } = typeof opt === 'boolean' ? { small: opt } : opt;
        labels.push({
            id: `${unitId}:${labels.length}`,
            text,
            unitId,
            section: u?.section ?? null,
            anchor: new THREE.Vector3(x, y, z),
            small: o.small,
            lift: o.lift,
            primary: o.primary,
            below: o.below
        });
    }

    const B = L.boiler;
    const D = B.depth;
    const zF = D / 2;
    const gr = L.grate;
    const gSlope = (gr.y1 - gr.y0) / Math.max(0.001, gr.x1 - gr.x0);
    /** height of the top of the grate bars at x */
    const grateY = (x: number) => gr.y0 + (Math.max(gr.x0, Math.min(gr.x1, x)) - gr.x0) * gSlope;
    const gyTop = Math.max(gr.y0, gr.y1);
    const gyLow = Math.min(gr.y0, gr.y1);
    /** height of the furnace roof at x (the reciprocating roof falls towards the front) */
    const roofY = (x: number) => B.y1 + ((Math.max(B.xMid, Math.min(B.x1, x)) - B.xMid) * (B.y1R - B.y1)) / (B.x1 - B.xMid);
    const roofLow = Math.min(B.y1, B.y1R);
    const sd = L.steamDrum;
    const wd = L.waterDrum;
    const col = L.collector;
    const SD = L.stackDuct;
    const ch = L.chimney;
    const isFixed = type === 'fixed' || type === 'fixed_water_cooled';
    /** outside face of the furnace front, where the fuel spout and the grate-end equipment meet it */
    const frontFace = L.bricks?.front ? L.bricks.front[1] : B.x1 + 0.15;
    /** inside face of the furnace front at grate level */
    const frontIn = L.bricks?.front ? L.bricks.front[0] : B.x1 - 0.15;

    // ---------------------------------------------------------------- chimney
    {
        // the stack belongs to the Fan & Pump section (the ID fan discharges into it)
        const g = unit('chimney', 'fan_pump', false);
        const steel = std(C.steel, { metalness: 0.55, roughness: 0.4 });
        const dark = std(C.steelDark);
        g.add(at(cylY(ch.base.r, ch.base.h, dark, 40), ch.x, 0));
        g.add(at(cylY(ch.r * 1.04, 0.12, dark, 40), ch.x, ch.base.h));
        g.add(at(cylY(ch.r, ch.top - ch.base.h, steel, 40), ch.x, ch.base.h));
        // flat cap ring on the top, like the drawing
        g.add(at(cylY(ch.cap.r, ch.cap.h, dark, 40), ch.x, ch.top - ch.cap.h));
        // cleaning door at the foot (a framed panel with a handle)
        const dr = ch.door;
        const zd = Math.sqrt(Math.max(0, ch.r * ch.r - dr.dx * dr.dx));
        g.add(at(box(dr.w, dr.h, 0.1, dark), ch.x + dr.dx, dr.y, zd));
        g.add(at(box(dr.w * 0.82, dr.h * 0.82, 0.04, steel), ch.x + dr.dx, dr.y, zd + 0.06));
        g.add(at(box(0.08, dr.h * 0.3, 0.06, dark), ch.x + dr.dx, dr.y - dr.h * 0.1, zd + 0.1));
        // fixed grates: a ladder up the left of the stack to a railed platform, as in the drawing
        if (L.ladder) {
            const red = std(C.frame);
            const top = L.ladder.y;
            const pw = L.ladder.w;
            const xs = ch.x - ch.r; // the stack's left face
            const r1 = xs - 0.05;
            const r2 = xs - 0.42;
            for (const x of [r1, r2]) g.add(at(box(0.06, top + 0.05, 0.06, red), x, (top + 0.05) / 2));
            for (let y = 0.42; y < top - 0.1; y += 0.42) g.add(at(box(0.37, 0.05, 0.05, red), (r1 + r2) / 2, y));
            const pd = 1.5;
            g.add(at(box(pw, 0.1, pd, red), xs - pw / 2, top));
            // railing round the platform: top rail, mid rail, close-set posts
            const rail = top + 1.0;
            for (const z of [-pd / 2, pd / 2]) {
                g.add(at(box(pw, 0.06, 0.06, red), xs - pw / 2, rail, z));
                g.add(at(box(pw, 0.04, 0.04, red), xs - pw / 2, top + 0.5, z));
                for (let i = 0; i <= 5; i++) g.add(at(box(0.05, 1.0, 0.05, red), xs - (i * pw) / 5, top + 0.5, z));
            }
            g.add(at(box(0.06, 0.06, pd, red), xs - pw, rail));
            g.add(at(box(0.04, 0.04, pd, red), xs - pw, top + 0.5));
            for (let i = 1; i < 6; i++) g.add(at(box(0.05, 1.0, 0.05, red), xs - pw, top + 0.5, -pd / 2 + (i * pd) / 6));
            // struts from the outer edge of the platform down to the stack
            const dy = top - L.ladder.strut;
            const sLen = Math.hypot(pw, dy);
            for (const z of [-pd / 2 + 0.08, pd / 2 - 0.08]) {
                const s = box(0.07, sLen, 0.07, red);
                s.rotation.z = Math.atan2(pw, dy);
                g.add(at(s, xs - pw / 2, (top + L.ladder.strut) / 2, z));
            }
        }
    }

    // ------------------------------------------------- induced draught fan
    const fanImpellers: THREE.Object3D[] = [];
    const fanDepth = L.idFan.r * 0.9;
    /** left face of the fan's outlet, where the chimney duct starts */
    const outFace = L.idFan.x - L.idFan.r - SD.outLen;
    const fanTop = L.idFan.y + L.idFan.r;

    function centrifugalFan(parent: THREE.Group, x: number, y: number, r: number, depth: number) {
        const green = std(C.green, { metalness: 0.2, roughness: 0.45 });
        const greenD = std(C.greenDark, { metalness: 0.2, roughness: 0.5 });
        parent.add(at(cylZ(r, depth, green, 48), x, y));
        // outlet: leaves the scroll to the left at the bottom, square to the chimney duct
        const ox1 = x - r * 0.25;
        parent.add(at(box(ox1 - outFace, SD.hOut, depth * 0.9, green), (outFace + ox1) / 2, SD.yLo + SD.hOut / 2));
        parent.add(at(box(0.08, SD.hOut + 0.14, depth * 0.9 + 0.14, greenD), outFace + 0.04, SD.yLo + SD.hOut / 2));
        // inlet ring + eye
        const ring = mesh(new THREE.TorusGeometry(r * 0.66, r * 0.07, 10, 40), greenD);
        parent.add(at(ring, x, y, depth / 2 + 0.02));
        const eye = mesh(new THREE.CircleGeometry(r * 0.64, 40), std('#1b2b14', { roughness: 0.9 }));
        parent.add(at(eye, x, y, depth / 2 + 0.015));
        // impeller (rotates): four broad blades like the drawing
        const imp = new THREE.Group();
        const bladeMat = std('#9bdc6a', { metalness: 0.3 });
        for (let i = 0; i < 4; i++) {
            const blade = new THREE.Shape();
            blade.moveTo(0, -r * 0.08);
            blade.quadraticCurveTo(r * 0.3, -r * 0.24, r * 0.56, -r * 0.1);
            blade.quadraticCurveTo(r * 0.42, r * 0.12, 0, r * 0.08);
            const bm = mesh(new THREE.ExtrudeGeometry(blade, { depth: 0.05, bevelEnabled: false }), bladeMat);
            const holder = new THREE.Group();
            holder.rotation.z = (i / 4) * Math.PI * 2;
            holder.add(bm);
            imp.add(holder);
        }
        imp.add(cylZ(r * 0.14, 0.12, greenD));
        parent.add(at(imp, x, y, depth / 2 + 0.04));
        fanImpellers.push(imp);
        // collar on top where the duct from the collector comes down
        if (L.fanDuct.kind === 'round') parent.add(at(cylY(L.fanDuct.r * 1.12, 0.22, greenD, 28), x, y + r - 0.12));
        // pedestal under the housing
        const pTop = y - r * 0.5;
        parent.add(at(box(r * 1.5, pTop, depth * 1.15, std(C.steelDark)), x + r * 0.15, pTop / 2));
    }

    /** Small motor seen end-on (axis along z) on a splayed foot, like the drawings. */
    function endMotor(parent: THREE.Group, x: number, y: number, r: number, len: number, zFront: number) {
        const green = std(C.green, { metalness: 0.25, roughness: 0.45 });
        const greenD = std(C.greenDark, { metalness: 0.25, roughness: 0.5 });
        parent.add(at(cylZ(r, len, green, 28), x, y, zFront - len / 2));
        for (let i = 0; i < 5; i++) parent.add(at(cylZ(r * 1.07, 0.04, greenD, 28), x, y, zFront - len + 0.12 + (i * (len - 0.24)) / 4));
        // terminal face (the "+" disc of the drawing)
        parent.add(at(cylZ(r * 0.6, 0.06, greenD, 24), x, y, zFront + 0.03));
        const foot = prism([[x - r * 1.35, 0], [x + r * 1.35, 0], [x + r * 0.55, y], [x - r * 0.55, y]], len * 0.8, green);
        parent.add(at(foot, 0, 0, zFront - len / 2));
        parent.add(at(box(r * 3.0, 0.08, len, std(C.steelDark)), x, 0.04, zFront - len / 2));
    }

    {
        const g = unit('id_fan', 'fan_pump');
        centrifugalFan(g, L.idFan.x, L.idFan.y, L.idFan.r, fanDepth);
        // anchored on the lowest point of the section; the chip hangs below it with the leader line on top
        const fanBox = new THREE.Box3().setFromObject(g);
        label('Fan & Pump', 'id_fan', L.idFan.x, fanBox.min.y, 0, { primary: true, below: true, lift: 16 });
    }
    {
        // the fan motor sits at the foot of the fan and drives it by belt
        const g = unit('id_motor', 'fan_pump');
        const m = L.idMotor;
        const zp = fanDepth / 2 + 0.22; // the belt runs in front of the fan
        endMotor(g, m.x, m.y, m.r, 0.9, zp - 0.12);
        const dark = std(C.steelDark);
        const pf = 0.3;
        const pm = m.r * 0.55;
        g.add(at(cylZ(pf, 0.1, dark, 28), L.idFan.x, L.idFan.y, zp));
        g.add(at(cylZ(0.07, 0.2, dark, 12), L.idFan.x, L.idFan.y, zp - 0.1));
        g.add(at(cylZ(pm, 0.1, dark, 24), m.x, m.y, zp));
        const dx = m.x - L.idFan.x;
        const dy = m.y - L.idFan.y;
        const dl = Math.hypot(dx, dy);
        const nx = -dy / dl;
        const ny = dx / dl;
        const belt = std('#2a2d31', { roughness: 0.8 });
        for (const s of [1, -1]) {
            g.add(pipe([
                [L.idFan.x + nx * pf * s, L.idFan.y + ny * pf * s, zp],
                [m.x + nx * pm * s, m.y + ny * pm * s, zp]
            ], 0.035, belt));
        }
    }

    // ----------------------------------------------------------- ductwork
    const ductMat = std(C.duct, { metalness: 0.6, roughness: 0.35 });
    const colLeft = col.kind === 'cyclone' ? col.x - col.r : col.x - col.w / 2;
    const colRight = col.kind === 'cyclone' ? col.x + col.r : col.x + col.w / 2;
    const yFanOut = SD.yLo + SD.hFan / 2;
    const yStackIn = SD.yLo + SD.hStack / 2;
    {
        const g = unit('ducts', null);
        const dark = std(C.steelDark);
        const fd = L.fanDuct;
        if (fd.kind === 'round') {
            // collector outlet (left side, near the top) -> across and down into the ID fan
            g.add(pipe([
                [colLeft + 0.15, fd.y, 0],
                [L.idFan.x, fd.y, 0],
                [L.idFan.x, fanTop - 0.1, 0]
            ], fd.r, ductMat, fd.r * 1.6));
            g.add(at(cylX(fd.r * 1.15, 0.12, dark), colLeft - 0.06, fd.y));
            g.add(at(cylX(fd.r * 1.08, 0.1, dark), L.idFan.x + fd.r * 2.4, fd.y));
            for (const y of [fanTop + 0.7, fd.y - fd.r * 2.6]) g.add(at(cylY(fd.r * 1.06, 0.1, dark, 28), L.idFan.x, y));
        } else {
            // square duct with a mitred elbow, as on the vibrating grate drawing
            const x0 = L.idFan.x - fd.w / 2;
            const x1 = L.idFan.x + fd.w / 2;
            const yT = fd.y + fd.h / 2;
            const yB = fd.y - fd.h / 2;
            const c = fd.w / 2;
            const dep = fanDepth;
            g.add(prism([[x0, fanTop - 0.15], [x1, fanTop - 0.15], [x1, yB], [colLeft + 0.1, yB], [colLeft + 0.1, yT], [x0 + c, yT], [x0, yT - c]], dep, ductMat));
            for (const y of fd.bands) g.add(at(box(fd.w + 0.1, 0.08, dep + 0.1, dark), L.idFan.x, y));
            g.add(at(box(0.1, fd.h + 0.14, dep + 0.14, dark), colLeft - 0.05, fd.y));
            g.add(at(box(0.1, fd.h + 0.1, dep + 0.1, dark), colLeft - 1.1, fd.y));
            // collar onto the fan scroll
            g.add(at(box(fd.w + 0.14, 0.14, dep + 0.14, dark), L.idFan.x, fanTop - 0.1));
        }
        // ID fan outlet -> chimney: a straight piece with a damper, then a transition widening to the stack
        const xs = outFace - SD.straight;
        const xc = ch.x + ch.r * 0.6;
        const dFan = fanDepth * 0.9;
        const dStack = Math.min(ch.r * 1.5, dFan * 1.4);
        g.add(at(box(SD.straight, SD.hFan, dFan, ductMat), outFace - SD.straight / 2, yFanOut));
        g.add(loft([xs, yFanOut, SD.hFan, dFan], [xc, yStackIn, SD.hStack, dStack], ductMat));
        g.add(at(box(0.07, SD.hFan + 0.14, dFan + 0.14, dark), xs, yFanOut));
        g.add(at(box(0.08, SD.hStack + 0.16, dStack + 0.16, dark), ch.x + ch.r * 0.96, yStackIn));
        g.add(at(cylZ(0.08, dFan + 0.3, dark), outFace - SD.straight / 2, yFanOut));
        g.add(at(cylZ(0.13, 0.06, dark), outFace - SD.straight / 2, yFanOut, dFan / 2 + 0.15));
        // boiler outlet -> collector inlet on its right side
        if (B.x0 - colRight > 0.05) {
            g.add(pipe([
                [B.x0 + 0.1, col.inletY, 0],
                [colRight - 0.15, col.inletY, 0]
            ], 0.42, ductMat));
        }
    }

    // ------------------------------------------------------ dust collector
    /** bottom of the collector's rotary valve, where the dust drops out */
    const coneOut = new THREE.Vector3();
    /** multicyclone tubes of the box collector (for the flows) */
    const boxTubes: Pt[] = [];
    {
        const g = unit('dust_collector', 'dust_collector');
        const grey = std('#b7bdc4', { metalness: 0.55, roughness: 0.4 });
        const dark = std(C.steelDark);
        // the cyclone tubes are drawn on the outside of the collector wall (hidden with See-through on)
        const art = std('#5d6670', { metalness: 0.4, roughness: 0.5 });
        const frame = std(C.frame, { metalness: 0.2, roughness: 0.6 });
        const struct = unit('collector_frame', null);
        const [fx0, fx1] = col.frame;
        const fcx = (fx0 + fx1) / 2;
        const fw = fx1 - fx0;
        let ox = col.x;
        if (col.kind === 'cyclone') {
            const bodyH = col.yTop - col.yBody;
            g.add(at(cylY(col.r, bodyH, grey, 40), col.x, col.yBody));
            for (const y of [col.yTop - 0.07, col.yBody - 0.05, ...col.beams]) g.add(at(cylY(col.r * 1.03, 0.12, dark, 40), col.x, y));
            // hood on top of the body, chamfered on the left like the drawing
            const hw = col.r * 2 + 0.1;
            const hh = col.hoodTop - col.yTop;
            g.add(at(prism([[-hw / 2, 0], [hw / 2, 0], [hw / 2, hh], [-hw / 2 + hh * 0.55, hh], [-hw / 2, hh * 0.45]], col.r * 2 + 0.1, grey), col.x, col.yTop));
            // long cone, its outlet pulled over to the left
            const coneH = col.yBody - col.yCone;
            const cg = new THREE.CylinderGeometry(col.r, 0.16, coneH, 40, 4);
            const p = cg.attributes.position as THREE.BufferAttribute;
            for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + col.coneShift * (0.5 - p.getY(i) / coneH));
            cg.computeVertexNormals();
            g.add(at(mesh(cg, grey), col.x, col.yCone + coneH / 2));
            ox = col.x + col.coneShift;
            // the cyclone tubes on the front of the body
            const zOn = (dx: number, inset: number) => Math.sqrt(Math.max(0, col.r * col.r - dx * dx)) - inset;
            if (col.tubes === 'cones') {
                const tr = col.r * 0.18;
                const cylH = (col.tubeTop - col.tubeBot) * 0.36;
                for (let i = 0; i < 5; i++) {
                    const dx = (i - 2) * col.r * 0.39;
                    const z = zOn(dx, tr * 0.15);
                    const t1 = at(cylY(tr, cylH, art, 18), col.x + dx, col.tubeTop - cylH, z);
                    const t2 = at(cylY(tr * 0.3, col.tubeTop - cylH - col.tubeBot, art, 18, tr), col.x + dx, col.tubeBot, z);
                    t1.scale.z = t2.scale.z = 0.5;
                    g.add(t1, t2);
                    wallArt.push(t1, t2);
                }
            } else {
                const rows = [col.tubeTop - (col.tubeTop - col.tubeBot) * 0.27, col.tubeTop - (col.tubeTop - col.tubeBot) * 0.73];
                const ch2 = (col.tubeTop - col.tubeBot) * 0.42;
                const cr = col.r * 0.14;
                for (let i = 0; i < 5; i++) {
                    const dx = (i - 2) * col.r * 0.42;
                    for (const y of rows) {
                        const cap = mesh(new THREE.CapsuleGeometry(cr, ch2 - cr * 2, 6, 14), art);
                        cap.scale.z = 0.4;
                        g.add(at(cap, col.x + dx, y, zOn(dx, cr * 0.2)));
                        wallArt.push(cap);
                    }
                }
            }
            label('Dust Collector', 'dust_collector', col.x, col.hoodTop + 0.5, 0, { primary: true });

            // frame: four columns, beams round the body, bracing under it
            const fd = col.r * 2 + 0.3;
            for (const x of [fx0, fx1]) {
                for (const dz of [-fd / 2, fd / 2]) struct.add(at(box(0.2, col.yTop + 0.07, 0.2, frame), x, (col.yTop + 0.07) / 2, dz));
                for (const y of [col.yTop, col.yBody, col.yBrace, ...col.beams]) struct.add(at(box(0.14, 0.14, fd, frame), x, y));
            }
            for (const dz of [-fd / 2, fd / 2]) {
                for (const y of [col.yTop, col.yBody, col.yBrace, ...col.beams]) struct.add(at(box(fw, 0.16, 0.16, frame), fcx, y, dz));
                const h = col.yBody - col.yBrace;
                const diag = Math.hypot(fw, h);
                for (const s of col.brace === 'x' ? [1, -1] : [1]) {
                    const br = box(0.09, diag, 0.09, frame);
                    br.rotation.z = s * Math.atan2(fw, h);
                    struct.add(at(br, fcx, (col.yBody + col.yBrace) / 2, dz));
                }
            }
        } else {
            const bodyH = col.yTop - col.yBody;
            g.add(at(box(col.w, bodyH, col.d, grey), col.x, col.yBody + bodyH / 2));
            // sloping roof hood
            const hh = col.hoodTop - col.yTop;
            g.add(at(prism([[-col.w / 2, 0], [col.w / 2, 0], [col.w / 2, hh], [-col.w / 2 + col.w * 0.3, hh]], col.d, grey), col.x, col.yTop));
            // the row of cyclone tubes on the front of the lower chamber
            const n = 6;
            const tw = (col.w - 0.3) / n;
            const mid = col.tubeBot + (col.tubeTop - col.tubeBot) * 0.38;
            for (let i = 0; i < n; i++) {
                const cx = col.x - col.w / 2 + 0.15 + (i + 0.5) * tw;
                const hw2 = tw * 0.4;
                const t = prism([[cx - hw2, col.tubeTop], [cx + hw2, col.tubeTop], [cx + hw2, mid], [cx + hw2 * 0.25, col.tubeBot], [cx - hw2 * 0.25, col.tubeBot], [cx - hw2, mid]], 0.06, art);
                g.add(at(t, 0, 0, col.d / 2 + 0.03));
                wallArt.push(t);
                // the real tubes, front and back, for the dust flows
                for (const tz of [-col.d * 0.22, col.d * 0.22]) boxTubes.push([cx, mid, tz]);
            }
            // one hopper under the body, with an inspection door on its face
            const hh2 = col.yBody - col.yCone;
            g.add(at(funnel(col.w, 0.36, hh2, col.d, 0.36, grey), col.x, col.yBody));
            const f = (col.yBody - col.door.y) / hh2;
            g.add(at(box(col.door.w, col.door.h, 0.05, std('#c9772f')), col.x, col.door.y, (col.d / 2) * (1 - f) + 0.18 * f + 0.04));
            label('Dust Collector', 'dust_collector', col.x, col.hoodTop + 0.5, 0, { primary: true });

            const fz = col.d / 2 + 0.06;
            for (const x of [fx0, fx1]) {
                for (const dz of [-fz, fz]) struct.add(at(box(0.18, col.yTop, 0.18, frame), x, col.yTop / 2, dz));
                for (const y of [col.yTop, ...col.beams, col.yBody, col.yFoot]) struct.add(at(box(0.14, 0.14, fz * 2, frame), x, y));
            }
            for (const dz of [-fz, fz]) {
                for (const y of [col.yTop, ...col.beams, col.yBody, col.yFoot]) struct.add(at(box(fw, 0.16, 0.16, frame), fcx, y, dz));
            }
        }
        // outlet: neck, then the green rotary valve with its flanges
        const green = std(C.green);
        const greenD = std(C.greenDark);
        const [vTop, vBot] = col.valve;
        const vH = vTop - vBot;
        if (col.yCone - vTop > 0.02) g.add(at(cylY(0.12, col.yCone - vTop + 0.05, grey, 16), ox, vTop));
        g.add(at(cylY(0.13, vH * 0.25, green, 20, 0.24), ox, vTop - vH * 0.25));
        g.add(at(cylY(0.17, vH * 0.75, green, 20), ox, vBot));
        for (const k of vH > 0.6 ? [0.0, 0.35, 0.72] : [0.0, 0.7]) g.add(at(cylY(0.25, 0.07, greenD, 20), ox, vBot + vH * k));
        if (vH > 0.6) g.add(at(cylX(0.08, 0.36, greenD, 12), ox - 0.3, vBot + vH * 0.55));
        coneOut.set(ox, vBot, 0);
    }

    // ------------------------------------------------------------- boiler
    const brick = brickTexture();
    disposables.push(brick);
    // the cut-away front of the boiler; "See-through" off closes it up
    const frontGlass = new THREE.MeshPhysicalMaterial({
        color: '#bcd6ee',
        transparent: true,
        opacity: 0.08,
        roughness: 0.1,
        metalness: 0,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    const brickMat = std('#ffffff', { map: brick, roughness: 0.9, metalness: 0 });
    /** the furnace outline in the front view (its roof may slope) */
    const furnOutline: [number, number][] = [[B.xMid, B.yFurn], [B.x1, B.yFurn], [B.x1, B.y1R], [B.xMid, B.y1]];
    // the gas passes over the baffle between the bank and the furnace
    const Hb = B.yTop - B.yBank;
    const bBot = isFixed ? B.yFurn : Math.min(B.yBank, grateY(B.xMid) + 0.1);
    const bTop = B.yBank + Hb * 0.72;
    {
        const g = unit('casing', null);
        const casing = std(C.casing, { roughness: 0.7, metalness: 0.1 });
        const roofMat = std(C.steel, { metalness: 0.4 });
        const convW = B.xMid - B.x0;
        // back walls: the bank stops at its hoppers, the furnace goes down to the grate
        g.add(at(box(convW, Hb, 0.15, casing), B.x0 + convW / 2, B.yBank + Hb / 2, -zF));
        brick.repeat.set((B.x1 - B.xMid) / 2.5, (B.y1 - B.yFurn) / 2.5);
        g.add(at(prism(furnOutline, 0.15, brickMat), 0, 0, -zF));
        // left wall
        g.add(at(box(0.15, Hb, D, casing), B.x0, B.yBank + Hb / 2));
        // bank roof (the steam drum sits in it) and the furnace roof, higher, over the furnace
        const dl = sd.x - sd.r * 0.8;
        const dr = sd.x + sd.r * 0.8;
        g.add(at(box(dl - B.x0 + 0.15, 0.18, D + 0.2, roofMat), (B.x0 - 0.15 + dl) / 2, B.yTop + 0.09));
        if (B.xMid - dr > 0.05) g.add(at(box(B.xMid - dr, 0.18, D + 0.2, roofMat), (dr + B.xMid) / 2, B.yTop + 0.09));
        g.add(prism([[B.xMid - 0.1, B.y1], [B.x1 + 0.15, B.y1R], [B.x1 + 0.15, B.y1R + 0.2], [B.xMid - 0.1, B.y1 + 0.2]], D + 0.2, roofMat));
        // furnace left wall above the bank roof
        if (B.y1 > B.yTop) g.add(at(box(0.15, B.y1 - B.yTop + 0.18, D, casing), B.xMid, (B.y1 + B.yTop) / 2));
        // baffle between bank and furnace (refractory, short of the roof so the gas turns over it)
        g.add(at(box(0.25, bTop - bBot, D, brickMat), B.xMid, (bTop + bBot) / 2));
        // brickwork round the bottom of the furnace
        if (L.bricks?.left) {
            const [x0, x1, y] = L.bricks.left;
            g.add(at(box(x1 - x0, y, D + 0.1, brickMat), (x0 + x1) / 2, y / 2));
        }
        // glass fronts (cut-away) with an edge frame so the volumes still read
        const edgeLine = () => new THREE.LineBasicMaterial({ color: '#f2b25c', transparent: true, opacity: 0.55 });
        {
            const front = box(convW, Hb, 0.02, frontGlass);
            front.castShadow = false;
            front.userData.op = 0.05;
            g.add(at(front, B.x0 + convW / 2, B.yBank + Hb / 2, zF));
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(convW, Hb, D)), edgeLine());
            g.add(at(edges, B.x0 + convW / 2, B.yBank + Hb / 2));
        }
        {
            const front = prism(furnOutline, 0.02, frontGlass);
            front.castShadow = false;
            front.userData.op = 0.05;
            g.add(at(front, 0, 0, zF));
            const shape = new THREE.Shape(furnOutline.map(([x, y]) => new THREE.Vector2(x, y)));
            const eg = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false });
            eg.translate(0, 0, -D / 2);
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(eg), edgeLine());
            eg.dispose();
            g.add(edges);
        }
        // roof lugs: the little T shapes on the furnace roof
        const lugMat = std(C.frame);
        for (const x of L.lugs) {
            for (const z of [zF - 0.3, -zF + 0.3]) {
                const y = roofY(x) + 0.2;
                g.add(at(box(0.1, 0.32, 0.1, lugMat), x, y + 0.16, z));
                g.add(at(box(0.42, 0.08, 0.14, lugMat), x, y + 0.34, z));
            }
        }
        // columns under the bank
        const red = std(C.frame);
        const greyCol = std('#9aa1a9', { metalness: 0.5 });
        for (const leg of L.legs) {
            for (const z of [-zF + 0.25, zF - 0.25]) g.add(at(box(leg.w, leg.top, 0.32, leg.grey ? greyCol : red), leg.x, leg.top / 2, z));
            // a beam carrying the bank from front to back
            g.add(at(box(leg.w, 0.2, D - 0.3, leg.grey ? greyCol : red), leg.x, leg.top - 0.1));
        }
    }
    if (L.sunkenPit) {
        // fixed grates: the furnace stands on a foundation; the ash pit is sunk into it
        const g = unit('foundation', null, false);
        const conc = std('#a3a7ac', { roughness: 0.95, metalness: 0.05 });
        const x0 = (L.bricks?.left ? L.bricks.left[0] : B.xMid) - 0.1;
        const x1 = frontFace + 0.1;
        g.add(at(box(x1 - x0, B.yFurn, D + 0.3, conc), (x0 + x1) / 2, B.yFurn / 2));
    }

    // furnace front wall (fuel side) = "Boiler Front" section
    {
        const g = unit('boiler_front', 'boiler_front');
        const casing = std(C.casing, { roughness: 0.7, metalness: 0.1 });
        if (L.bricks?.front) {
            // brickwork up to a ledge, the casing above it
            const [x0, x1, y] = L.bricks.front;
            g.add(at(box(x1 - x0, y, D + 0.1, brickMat), (x0 + x1) / 2, y / 2));
            g.add(at(box(x1 - B.x1 + 0.2, 0.14, D + 0.1, std(C.steel, { metalness: 0.4 })), (B.x1 + x1) / 2, y + 0.07));
            g.add(at(box(0.25, B.y1R - y, D, casing), B.x1, (B.y1R + y) / 2));
        } else {
            const H = B.y1R - B.yFurn;
            g.add(at(box(0.3, H, D, brickMat), B.x1, B.yFurn + H / 2));
            // steel channel up the corner, like the drawing
            for (const z of [zF - 0.08, -zF + 0.08]) g.add(at(box(0.16, H + 0.2, 0.16, std('#8f979f', { metalness: 0.5 })), B.x1 + 0.1, B.yFurn + H / 2, z));
        }
        // fire door (above the grate-end equipment where there is some)
        const ge = L.grateEnd;
        const doorY = Math.max(gyLow + 1.0, ge ? (ge.kind === 'housing' ? ge.yTop : ge.plate.y0) + 0.6 : 0);
        g.add(at(box(0.12, 0.8, 1.0, std('#4a4f57', { metalness: 0.6 })), frontFace + 0.04, doorY, 1.3));
        g.add(at(cylX(0.05, 0.25, std('#d0d4d9')), frontFace + 0.15, doorY, 1.65));
        // pressure gauge
        const gauge = cylX(0.2, 0.08, std('#f2f2f2', { metalness: 0.1, roughness: 0.3 }));
        g.add(at(gauge, B.x1 + 0.17, B.y1R - 2.2, -0.8));
        // fixed grates: water pipes on the casing above the brickwork, with a valve at the bottom
        if (L.frontPipe) {
            const fp = L.frontPipe;
            const blue = std(C.blue, { metalness: 0.35 });
            for (const [dz, k] of [[0, 1], [0.32, 0.6]] as const) {
                const out = B.x1 + (fp.out - B.x1) * k;
                g.add(pipe([[B.x1 + 0.1, fp.yTop, zF - 0.9 + dz], [out, fp.yTop, zF - 0.9 + dz], [out, fp.yBot, zF - 0.9 + dz], [B.x1 + 0.1, fp.yBot, zF - 0.9 + dz]], 0.07, blue, 0.2));
            }
            g.add(at(cylZ(0.15, 0.2, blue, 20), fp.out - 0.05, fp.yBot, zF - 0.7));
        }
        label('Boiler Front Section', 'boiler_front', frontFace + 0.2, B.y1R - 1.6, zF - 0.3, { primary: true });
    }

    // ------------------------------------------------------------- drums
    let steamPath: Pt[] = [];
    const steamTip = new THREE.Vector3();
    {
        const g = unit('steam_drum', 'steam_drum');
        const shell = std(C.drum, { metalness: 0.6, roughness: 0.3 });
        g.add(at(cylZ(sd.r, D + 0.6, shell, 40), sd.x, sd.y));
        for (const s of [1, -1]) {
            const cap = mesh(new THREE.SphereGeometry(sd.r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), shell);
            cap.rotation.x = (s * Math.PI) / 2;
            cap.scale.y = 0.35;
            g.add(at(cap, sd.x, sd.y, s * (D / 2 + 0.3)));
        }
        // safety valves + auto vent (clear of the steam outlet in the middle)
        for (const z of [-1.6, -0.9, 0.9]) {
            g.add(at(cylY(0.09, 0.45, std('#d33b2f')), sd.x, sd.y + sd.r - 0.05, z));
            g.add(at(cylY(0.14, 0.12, std('#d33b2f')), sd.x, sd.y + sd.r + 0.38, z));
        }
        // level gauge glass on the drum end
        g.add(at(box(0.12, 1.1 * Math.min(1, sd.r / 0.9), 0.1, std('#7ec8ff', { emissive: '#1b5d99', emissiveIntensity: 0.6 })), sd.x + sd.r * 0.7, sd.y - 0.2, D / 2 + 0.45));
        // steam outlet
        const red = std(C.red, { metalness: 0.35 });
        const dark = std(C.steelDark);
        const so = L.steamOut;
        const yUp = sd.y + sd.r + so.up;
        const xEnd = sd.x + so.run;
        const valve = (x: number, y: number) => {
            g.add(at(cylX(0.2, 0.34, red), x, y));
            for (const dx of [-0.2, 0.2]) g.add(at(cylX(0.26, 0.06, dark), x + dx, y));
            g.add(at(cylY(0.035, 0.38, dark, 8), x, y));
            const wheel = mesh(new THREE.TorusGeometry(0.17, 0.03, 6, 20), dark);
            wheel.rotation.x = Math.PI / 2;
            g.add(at(wheel, x, y + 0.4));
        };
        if (so.kind === 'elbow') {
            // up from the top of the drum, along to the stop valve, ending in a flange
            steamPath = [[sd.x, sd.y + sd.r - 0.1, 0], [sd.x, yUp, 0], [xEnd, yUp, 0]];
            g.add(pipe(steamPath, 0.15, red, 0.35));
            g.add(at(cylY(0.24, 0.07, dark, 20), sd.x, sd.y + sd.r + 0.12));
            valve(so.valve, yUp);
            g.add(at(cylX(0.26, 0.08, dark), xEnd, yUp));
            steamTip.set(xEnd + 0.15, yUp, 0);
        } else {
            // an inverted U from the drum down onto the steam main, which runs along above the roof
            steamPath = [[sd.x, sd.y + sd.r - 0.1, 0], [sd.x, yUp, 0], [xEnd, yUp, 0], [xEnd, so.headerY, 0], [so.headerEnd, so.headerY, 0]];
            g.add(pipe(steamPath.slice(0, 4), 0.14, red, 0.3));
            const hx0 = xEnd - 0.2;
            g.add(at(cylX(0.17, so.headerEnd - hx0, red), (hx0 + so.headerEnd) / 2, so.headerY));
            valve(xEnd + 0.5, so.headerY);
            valve(so.headerEnd - 0.4, so.headerY);
            g.add(at(cylX(0.25, 0.06, dark), so.headerEnd, so.headerY));
            for (const x of [hx0 + 0.15, so.headerEnd - 0.15]) {
                const yr = Math.min(roofY(x), x < B.xMid ? B.yTop : roofY(x)) + 0.2;
                g.add(at(cylY(0.04, so.headerY - yr, dark, 8), x, yr));
            }
            steamTip.set(so.headerEnd + 0.25, so.headerY, 0);
        }
        label('Steam Drum', 'steam_drum', sd.x - 0.4, sd.y + sd.r + 0.55, zF, { primary: true });
    }
    {
        const g = unit('water_drum', 'water_drum');
        const shell = std('#3ea0ea', { metalness: 0.45, roughness: 0.35 });
        // the whole drum, end caps included, stays inside the casing
        const capH = wd.r * 0.35;
        const bodyLen = D - 0.3 - 2 * capH;
        g.add(at(cylZ(wd.r, bodyLen, shell, 40), wd.x, wd.y));
        for (const s of [1, -1]) {
            const cap = mesh(new THREE.SphereGeometry(wd.r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), shell);
            cap.rotation.x = (s * Math.PI) / 2;
            cap.scale.y = 0.35;
            g.add(at(cap, wd.x, wd.y, (s * bodyLen) / 2));
        }
        // blowdown valve below the drum
        g.add(at(cylY(0.07, 0.5, std(C.steelDark)), wd.x, wd.y - wd.r - 0.45, 1.5));
        g.add(at(box(0.3, 0.22, 0.22, std('#c23a2f')), wd.x, wd.y - wd.r - 0.5, 1.5));
        label('Water Drum', 'water_drum', wd.x, wd.y + wd.r + 0.25, zF, { primary: true });
    }

    // -------------------------------------------------- tubes (visual only)
    // Generating bank: nested loops seen square-on from the front, as in the drawings. Each tube
    // leaves the steam drum, runs out at a slant to its corner, straight down the side of the bank,
    // and back in to the water drum - cold downcomers on the left, hot risers on the right.
    const loopN = 7;
    const loopZ = [-1.65, -0.55, 0.55, 1.65];
    function bankLoop(side: 1 | -1, i: number, z: number): Pt[] {
        const f = i / (loopN - 1); // 0 = innermost, 1 = outermost
        const xOut = side < 0 ? B.x0 + 0.3 : B.xMid - 0.32;
        const xIn = sd.x + side * Math.max(0.5, Math.min(sd.r, wd.r) * 0.75);
        const xV = xIn + (xOut - xIn) * f;
        const aS = 0.35 + 1.0 * f;
        const s0: Pt = [sd.x + side * Math.sin(aS) * sd.r * 0.97, sd.y - Math.cos(aS) * sd.r * 0.97, z];
        const yT = s0[1] - Math.abs(xV - s0[0]) * Math.tan(0.55 - 0.15 * f) - 0.15;
        const aW = 0.55 + 0.97 * f;
        const w0: Pt = [wd.x + side * Math.sin(aW) * wd.r * 0.97, wd.y + Math.cos(aW) * wd.r * 0.97, z];
        const yB = Math.max(B.yBank + 0.1, w0[1] + Math.abs(xV - w0[0]) * Math.tan(0.06 + 0.55 * (1 - f)));
        return [s0, [xV, yT, z], [xV, yB, z], w0];
    }
    // furnace water walls: rows of vertical tubes across the furnace, front and back (seen face on from the front)
    const wallZ = [-(zF - 0.35), zF - 0.35];
    const hdrTop = (x: number) => roofY(x) - 0.45;
    const wx0 = Math.max(B.xMid + 0.4, (L.bricks?.left?.[1] ?? -1e9) + 0.2);
    const wx1 = Math.min(B.x1 - 0.45, frontIn - 0.15);
    const hdrBot = (x: number) => Math.max(grateY(x), B.yFurn) + 0.45;
    const feedPaths: Pt[][] = [];
    const riser = (z: number, dz: number): Pt[] => [
        [wx0 - 0.1, hdrTop(wx0), z + dz],
        [B.xMid - 0.1, Math.min(B.yTop, B.y1) - 0.3, z * 0.9 + dz],
        [sd.x + sd.r + 0.5, sd.y - 0.15, z * 0.7 + dz],
        [sd.x + sd.r * 0.85, sd.y - 0.1, z * 0.55 + dz]
    ];
    {
        const g = unit('tubes', null);
        const red = std(C.red, { metalness: 0.3, roughness: 0.45 });
        const blue = std(C.blue, { metalness: 0.3, roughness: 0.45 });
        for (const z of loopZ) {
            for (let i = 0; i < loopN; i++) {
                g.add(pipe(bankLoop(-1, i, z), 0.05, blue, 0.3));
                g.add(pipe(bankLoop(1, i, z), 0.05, red, 0.3));
            }
        }

        const nW = Math.max(6, Math.round((wx1 - wx0) / 0.3) + 1);
        const geo = new THREE.CylinderGeometry(0.05, 0.05, 1, 10);
        disposables.push(geo);
        const wall = new THREE.InstancedMesh(geo, red, nW * wallZ.length);
        const m4 = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        let k = 0;
        for (const z of wallZ) {
            for (let i = 0; i < nW; i++) {
                const x = wx0 + (i * (wx1 - wx0)) / (nW - 1);
                const y0 = hdrBot(x);
                const y1 = hdrTop(x);
                m4.compose(new THREE.Vector3(x, (y0 + y1) / 2, z), q, new THREE.Vector3(1, y1 - y0, 1));
                wall.setMatrixAt(k++, m4);
            }
        }
        wall.castShadow = true;
        g.add(wall);
        for (const z of wallZ) {
            // top header (under the roof), and the risers along under the roof back to the steam drum
            g.add(pipe([[wx0 - 0.15, hdrTop(wx0 - 0.15), z], [wx1 + 0.15, hdrTop(wx1 + 0.15), z]], 0.11, red));
            for (const dz of [-0.18, 0.18]) g.add(smoothTube(riser(z, dz), 0.06, red));
            // bottom header just above the grate (following its slope), fed from the water drum
            g.add(pipe([[wx0 - 0.15, hdrBot(wx0), z], [wx1 + 0.15, hdrBot(wx1), z]], 0.1, blue));
            const feed: Pt[] = [
                [wd.x + wd.r * 0.7, wd.y - wd.r * 0.3, z * 0.75],
                [B.xMid - 0.05, wd.y - wd.r * 0.3, z * 0.75],
                [B.xMid - 0.05, hdrBot(wx0), z],
                [wx0 - 0.15, hdrBot(wx0), z]
            ];
            feedPaths.push(feed);
            g.add(pipe(feed, 0.08, blue, 0.3));
        }
        // reciprocating / vibrating: water pipes from the water drum down to the grate's inlet header
        if (L.feedPipes) {
            const hx = gr.x0 - 0.2;
            const hy = grateY(gr.x0) - 0.1;
            g.add(at(cylZ(0.13, D - 0.6, blue), hx, hy));
            const px = wd.x + 0.25;
            for (const z of [-1.1, 1.1]) {
                const pts: Pt[] = [[px, wd.y - wd.r * 0.8, z * 0.4], [px, hy, z], [hx, hy, z]];
                feedPaths.push(pts);
                g.add(pipe(pts, 0.1, blue, 0.4));
            }
        }
    }

    // ---------------------------------------------------- bank ash hoppers
    {
        const g = unit('hoppers', null);
        const mat = std('#9a8a74', { roughness: 0.8, metalness: 0.2 });
        const dTop = D - 0.4;
        L.hoppers.forEach((h) => {
            g.add(frustum([h.top[0], h.top[1], B.yBank, dTop], [h.bot[0], h.bot[1], h.yBot, h.dBot], mat));
            // a rim round the top
            g.add(at(box(h.top[1] - h.top[0] + 0.1, 0.1, dTop + 0.1, std(C.steelDark)), (h.top[0] + h.top[1]) / 2, B.yBank - 0.05));
            const cx = (h.bot[0] + h.bot[1]) / 2;
            if (h.neck) {
                // round neck with a rounded end, and a ring where it joins the hopper
                const n = h.neck;
                g.add(at(cylY(n.r, h.yBot - n.y - n.r + 0.05, mat, 18), cx, n.y + n.r));
                const end = mesh(new THREE.SphereGeometry(n.r, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat);
                g.add(at(end, cx, n.y + n.r));
                const ring = mesh(new THREE.TorusGeometry(n.r * 1.1, 0.04, 8, 24), std(C.steelDark));
                ring.rotation.x = Math.PI / 2;
                g.add(at(ring, cx, h.yBot - (h.yBot - n.y) * 0.45));
            } else if (h.stub) {
                const w = h.bot[1] - h.bot[0];
                g.add(at(box(w, h.stub, h.dBot, mat), cx, h.yBot - h.stub / 2));
                g.add(at(box(w + 0.12, 0.06, h.dBot + 0.12, std(C.steelDark)), cx, h.yBot - h.stub));
            } else {
                // open bottom with a lip
                g.add(at(box(h.bot[1] - h.bot[0] + 0.1, 0.06, h.dBot + 0.1, std(C.steelDark)), cx, h.yBot));
            }
        });
    }

    // ---------------------------------------------------------------- grate
    const grateAnim: { obj: THREE.Object3D; base: THREE.Vector3; dir: THREE.Vector3; phase: number; amp: number; freq: number }[] = [];
    const ash = std('#9b8f80', { roughness: 0.85, metalness: 0.15 });
    {
        const g = unit('grate', 'grate_section');
        const len = Math.hypot(gr.x1 - gr.x0, gr.y1 - gr.y0);
        const ang = Math.atan2(gr.y1 - gr.y0, gr.x1 - gr.x0);
        const holder = new THREE.Group();
        holder.position.set((gr.x0 + gr.x1) / 2, (gr.y0 + gr.y1) / 2, 0);
        holder.rotation.z = ang;
        g.add(holder);
        const iron = std(C.iron, { metalness: 0.5, roughness: 0.6 });
        const width = D - 0.4;

        if (isFixed) {
            const n = 16;
            for (let i = 0; i < n; i++) {
                const z = -width / 2 + (i + 0.5) * (width / n);
                holder.add(at(box(len, 0.14, width / n - 0.05, iron), 0, 0, z));
            }
            // bearer bars front / centre / rear
            for (const fx of [-0.45, 0, 0.45]) holder.add(at(box(0.16, 0.2, width, std(C.steelDark)), fx * len, -0.17));
            if (type === 'fixed_water_cooled') {
                // water tubes run front to back under the bars (the row of tube ends seen from the front),
                // joined by a header along each side
                const blue = std(C.blue, { metalness: 0.35 });
                const n2 = 12;
                for (let i = 0; i < n2; i++) holder.add(at(cylZ(0.085, width + 0.3, blue, 16), -len / 2 + (i + 0.5) * (len / n2), -0.17));
                for (const z of [-(width / 2 + 0.15), width / 2 + 0.15]) holder.add(at(cylX(0.11, len + 0.2, blue), 0, -0.17, z));
            }
        } else if (type === 'reciprocating') {
            const steps = 9;
            const stepL = len / steps;
            for (let i = 0; i < steps; i++) {
                const bar = box(stepL * 1.15, 0.2, width, iron);
                bar.position.set(-len / 2 + (i + 0.5) * stepL, (i % 2) * 0.05, 0);
                holder.add(bar);
                if (i % 2 === 0) grateAnim.push({ obj: bar, base: bar.position.clone(), dir: new THREE.Vector3(1, 0, 0), phase: 0, amp: stepL * 0.18, freq: 0.35 });
            }
            // hydraulic power pack under the bank on its stand, its ram pushing into the grate
            if (L.hydraulic) {
                const hp = L.hydraulic;
                const red = std(C.frame);
                g.add(at(cylX(hp.r, hp.len, std(C.green)), hp.x, hp.y));
                for (let i = 0; i < 4; i++) g.add(at(cylX(hp.r * 1.04, 0.04, std(C.greenDark)), hp.x - hp.len * 0.35 + (i * hp.len * 0.7) / 3, hp.y));
                const sy = hp.y - hp.r - 0.07;
                g.add(at(box(hp.len + 0.2, 0.14, 1.1, red), hp.x, sy));
                g.add(at(box(hp.len + 0.2, 0.1, 1.1, red), hp.x, hp.y + hp.r + 0.15));
                for (const dx of [-(hp.len / 2 + 0.05), hp.len / 2 + 0.05]) {
                    for (const z of [-0.5, 0.5]) g.add(at(box(0.1, hp.y + hp.r + 0.2, 0.1, red), hp.x + dx, (hp.y + hp.r + 0.2) / 2, z));
                }
                const rodEnd = gr.x0 + 0.3;
                const rx0 = hp.x + hp.len / 2;
                g.add(at(cylX(0.06, rodEnd - rx0, std('#d9dde2', { metalness: 0.6 })), (rodEnd + rx0) / 2, hp.y));
            }
        } else {
            // vibrating: one tuyere plate deck on leaf springs
            const deck = new THREE.Group();
            deck.add(box(len, 0.16, width, iron));
            const slotMat = std('#8d939a', { emissive: '#5f646a', emissiveIntensity: 0.35 });
            for (let i = 0; i < 24; i++) {
                const slot = box(0.04, 0.02, width * 0.95, slotMat);
                slot.userData.fx = true; // the air slots stay as drawn (grey), not glass
                deck.add(at(slot, -len / 2 + (i + 0.5) * (len / 24), 0.09));
            }
            holder.add(deck);
            // the deck is drawn static: the shaking animation was removed
            for (let i = 0; i < 6; i++) {
                const spring = box(0.06, 0.6, width * 0.9, std(C.steelDark));
                spring.rotation.z = -0.35;
                holder.add(at(spring, -len / 2 + 0.4 + (i * (len - 0.8)) / 5, -0.38));
            }
            // water tube along the bottom of the grate frame
            holder.add(at(cylX(0.08, len, std(C.blue, { metalness: 0.35 })), 0, -0.95, zF - 0.5));
        }
        label('Grate Section', 'grate', (Math.max(gr.x0, B.xMid) + Math.min(gr.x1, B.x1)) / 2, gyTop + 0.35, zF - 0.2, { primary: true });

        if (L.sunkenPit) {
            // fixed: the ash pit is a tray sunk into the foundation under the grate
            const p = L.sunkenPit;
            const top = B.yFurn - 0.02;
            const bot = B.yFurn - p.depth;
            g.add(prism([[p.x0, top], [p.x1, top], [p.xb1, bot], [p.xb0, bot]], D * 0.7, ash));
        } else {
            // under-grate air chamber on a beam, the ash pits below it on the floor
            const y0 = B.yFurn;
            g.add(prism([[gr.x0, y0], [gr.x1, y0], [gr.x1, grateY(gr.x1) - 0.22], [gr.x0, grateY(gr.x0) - 0.22]], D - 0.3, std('#d9cfae', { roughness: 0.8 })));
            g.add(at(box(gr.x1 - gr.x0 + 0.2, 0.12, D, std(C.frame)), (gr.x0 + gr.x1) / 2, y0 - 0.06));
        }
        L.ashPits.forEach((p) => {
            g.add(at(funnel(p.w, p.w * 0.42, p.h - 0.02, D * 0.75, D * 0.35, ash), p.x, p.h - 0.02));
            const f = 0.45;
            g.add(at(box(p.w * 0.42, p.h * 0.35, 0.04, std(C.steelDark)), p.x, p.h * (1 - f), ((D * 0.75) / 2) * (1 - f) + ((D * 0.35) / 2) * f + 0.03));
        });
        if (L.vgMotor) endMotor(g, L.vgMotor.x, L.vgMotor.y, L.vgMotor.r, 0.7, zF - 0.4);
    }

    // --------------------------- equipment under the fuel supply, outside the front wall
    const endPipes: Pt[][] = [];
    let ashOut: Pt | null = null;
    if (L.grateEnd) {
        const ge = L.grateEnd;
        const g = unit('grate_end', 'grate_section');
        const blue = std(C.blue, { metalness: 0.35 });
        const dark = std(C.steelDark);
        const dep = D * 0.75;
        const xw = frontFace;
        const pipeZ = [-0.7, -1.2, -1.7];
        if (ge.kind === 'housing') {
            // reciprocating: grate-end housing with its cooling-water pipes, tank and drive motor
            const orange = std(C.casing, { roughness: 0.6 });
            const yb = B.yFurn;
            const xa = B.x1 - 0.1;
            const topAt = (x: number) => ge.yTop - ((x - xa) * 0.35) / (ge.x1 - xa);
            g.add(prism([[xa, yb], [ge.x1, yb], [ge.x1, topAt(ge.x1)], [xa, topAt(xa)]], dep, orange));
            const t = ge.tank;
            g.add(at(cylY(t.r, t.yTop - yb, std('#d8c98a', { roughness: 0.6 }), 24), t.x, yb, 0.9));
            for (const y of [yb, t.yTop - 0.04]) g.add(at(cylY(t.r + 0.04, 0.05, dark, 24), t.x, y, 0.9));
            endMotor(g, ge.motor.x, ge.motor.y, ge.motor.r, 0.6, dep / 2 - 0.1);
            g.add(at(box(ge.x1 - xa + 0.4, 0.1, dep, dark), (xa + ge.x1) / 2 + 0.1, 0.05));
            const p = ge.pipes;
            pipeZ.forEach((z, i) => {
                const y0 = p.y0 - (i * (p.y0 - p.y1)) / 2;
                const xr = p.x - i * 0.14;
                const yEnd = p.y + i * 0.12;
                const pts: Pt[] = [[xw, y0, z], [xr, y0 - 0.25, z], [xr, yEnd, z], [ge.x1 - 0.1, yEnd, z]];
                endPipes.push(pts);
                g.add(pipe(pts, 0.08, blue, 0.22));
            });
            g.add(at(cylZ(0.14, 1.3, blue, 16), ge.x1 + 0.08, p.y + 0.12, -1.2));
            ashOut = [B.x1 + 0.5, yb + 0.15, 0];
        } else {
            // vibrating: sloping plate over the ash chute, brick column, submerged ash conveyor inlet
            const red = std(C.chute, { roughness: 0.6 });
            const green = std(C.green, { roughness: 0.6 });
            const pl = ge.plate;
            const plateL = Math.hypot(pl.x1 - B.x1, pl.y0 - pl.y1);
            const plate = box(plateL, 0.14, dep, std(C.casing, { roughness: 0.6 }));
            plate.rotation.z = Math.atan2(pl.y1 - pl.y0, pl.x1 - B.x1);
            g.add(at(plate, (B.x1 + pl.x1) / 2, (pl.y0 + pl.y1) / 2));
            // the chute walls under the plate, down to the conveyor
            const cv = ge.conveyor;
            g.add(prism([[B.x1 - 0.05, cv.yTop + 0.1], [cv.x1, cv.yTop + 0.1], [cv.x1, pl.y1 - 0.1], [B.x1 - 0.05, pl.y0 - 0.1]], dep * 0.85, red));
            const [c0, c1] = ge.column;
            g.add(at(box(c1 - c0, pl.y1, dep, brickMat), (c0 + c1) / 2, pl.y1 / 2));
            g.add(at(box(cv.x1 - cv.x0, cv.yTop, dep * 0.8, green), (cv.x0 + cv.x1) / 2, cv.yTop / 2));
            for (let i = 0; i < 4; i++) g.add(at(box(cv.x1 - cv.x0 + 0.06, 0.05, dep * 0.82, std(C.greenDark)), (cv.x0 + cv.x1) / 2, 0.15 + (i * (cv.yTop - 0.3)) / 3));
            // cooling-water pipes from the front wall down to a header at the end of the plate
            const p = ge.pipes;
            g.add(at(cylZ(0.13, dep, blue), p.x, p.y));
            pipeZ.forEach((z, i) => {
                const y0 = p.y0 - (i * (p.y0 - p.y1)) / 2;
                const pts: Pt[] = [[xw, y0, z], [p.x, y0 - 0.3, z], [p.x, p.y + 0.12, z]];
                endPipes.push(pts);
                g.add(pipe(pts, 0.08, blue, 0.25));
            });
            ashOut = [(cv.x0 + cv.x1) / 2, cv.yTop - 0.2, 0];
        }
    }

    // ------------------------------------------------------- fuel supply
    {
        const g = unit('fuel_supply', 'boiler_front');
        const f = L.fuel;
        const fd = f.feeder;
        const chute = std(C.chute, { roughness: 0.6, metalness: 0.25 });
        const green = std(C.green);
        const greenD = std(C.greenDark);
        const dark = std(C.steelDark);
        // feeder on top
        if (fd.kind === 'box') {
            g.add(at(box(fd.w, f.yTop - fd.yBot, fd.w, green), f.x, (f.yTop + fd.yBot) / 2));
            g.add(at(box(fd.w + 0.12, 0.08, fd.w + 0.12, greenD), f.x, f.yTop));
            g.add(at(cylZ(fd.w * 0.3, fd.w + 0.06, greenD), f.x, (f.yTop + fd.yBot) / 2));
        } else if (fd.kind === 'funnel') {
            g.add(at(cylY(f.r * 1.05, f.yTop - fd.yBot, green, 28, fd.w / 2), f.x, fd.yBot));
            g.add(at(cylY(fd.w / 2 + 0.06, 0.08, greenD, 28), f.x, f.yTop - 0.04));
        } else {
            const yRib = fd.yRib ?? f.yTop;
            const cone = fd.yBot + (yRib - fd.yBot) * 0.38;
            g.add(at(box(fd.w, f.yTop - yRib, fd.w, green), f.x, (f.yTop + yRib) / 2));
            g.add(at(cylZ(fd.w * 0.3, fd.w + 0.06, greenD), f.x, (f.yTop + yRib) / 2));
            g.add(at(box(fd.w * 1.05, yRib - cone, fd.w * 1.05, green), f.x, (yRib + cone) / 2));
            for (let i = 0; i < 4; i++) g.add(at(box(fd.w * 1.1, 0.05, fd.w * 1.1, greenD), f.x, cone + 0.1 + (i * (yRib - cone - 0.2)) / 3));
            g.add(at(funnel(fd.w * 1.05, f.r * 1.6, cone - fd.yBot, fd.w * 1.05, f.r * 1.6, green), f.x, cone));
        }
        // the red chute: straight down, then angled in towards the furnace
        const k = f.knee;
        g.add(pipe([[f.x, fd.yBot + 0.02, 0], [f.x, f.yBend, 0], [k.x, k.y, 0]], f.r, chute, 0.35));
        g.add(at(mesh(new THREE.SphereGeometry(f.r, 20, 12), chute), k.x, k.y));
        g.add(at(cylY(f.r * 1.15, 0.08, std(C.frame), 24), f.x, fd.yBot - 0.06));
        // flanged spout through the front wall
        const ang = Math.atan2(k.y - f.yIn, k.x - frontFace);
        const fl = box(0.1, f.r * 2.4, f.r * 2.3, dark);
        fl.rotation.z = ang;
        g.add(at(fl, k.x, k.y));
        const sh = f.r * 2.1;
        g.add(loft([frontFace - 0.12, f.yIn, sh * 0.7, sh * 0.9], [k.x, k.y, sh, sh * 1.05], std(C.casing, { roughness: 0.6 })));
        // a hatch on the chute
        g.add(at(box(0.08, 0.5, 0.35, dark), f.x + f.r + 0.02, (f.yBend + fd.yBot) / 2 + 0.3));
    }

    // ---------------------------------------------------------- flows
    const dot = dotTexture();
    const soft = dotTexture(true);
    const cloud = cloudTexture();
    disposables.push(dot, soft, cloud);

    const streams: Stream[] = [];
    function stream(kind: FlowKind, pts: Pt[], count: number, speed: number, size = 0.32, corner = 0.5, jitter = 0.05, color?: string) {
        const samples = sampled(elbowPath(pts, corner));
        streams.push({ kind, samples, color: new THREE.Color(color ?? FLOW_COLOR[kind]), count, speed, size, offset: Math.random(), jitter });
    }
    function curveStream(kind: FlowKind, pts: Pt[], count: number, speed: number, size: number, color?: string) {
        const c = new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal');
        streams.push({ kind, samples: sampled(c), color: new THREE.Color(color ?? FLOW_COLOR[kind]), count, speed, size, offset: Math.random(), jitter: 0 });
    }

    const sdLevel = sd.y - sd.r * 0.08; // water surface in the steam drum
    {
        const fx = (B.xMid + B.x1) / 2;
        /** right-hand end of the part of the grate inside the furnace */
        const gx1 = Math.min(gr.x1, frontIn - 0.1);
        const fd = L.fanDuct;
        const colIn = col.inletY;
        const inEnd = colRight - (col.kind === 'cyclone' ? 0.25 : 0.2);

        // hot flue gas: furnace -> over the baffle -> down the bank -> out to the collector
        for (const z of [-1.6, -0.6, 0.4, 1.4]) {
            stream('flue', [
                [fx, gyTop + 0.6, z],
                [fx, roofY(fx) - 1.0, z],
                [B.xMid - 0.3, Math.min(B.yTop, B.y1) - 1.1, z],
                [B.xMid - 0.6, wd.y + wd.r + 0.9, z * 0.6],
                [B.x0 + 1.0, wd.y + wd.r + 0.7, z * 0.6],
                [B.x0 + 0.9, colIn, 0],
                [B.x0 - 0.3, colIn, 0],
                [inEnd, colIn, 0]
            ], 18, 0.05, 0.34, 0.9, 0.14);
        }
        // cleaned gas: up the collector core, out of its left side, down into the ID fan,
        // out of the fan's low outlet, through the transition and up the chimney
        const coreFrom: Pt = col.kind === 'cyclone' ? [col.x, col.yBody - 0.4, 0] : [col.x, col.yBody + 0.8, 0];
        stream('flue', [
            coreFrom,
            [col.x, fd.y, 0],
            [colLeft, fd.y, 0],
            [L.idFan.x, fd.y, 0],
            [L.idFan.x, fanTop, 0],
            [L.idFan.x - L.idFan.r * 0.4, yFanOut, 0],
            [outFace - SD.straight, yFanOut, 0],
            [ch.x, yStackIn, 0],
            [ch.x, ch.top, 0]
        ], 40, 0.04, 0.28, 0.8, 0.08, '#d8b48a');

        // fuel down the chute and onto the grate
        const f = L.fuel;
        const xa = gx1 - 0.4;
        const xb = Math.max(gr.x0, B.xMid) + 0.5;
        for (const z of [-0.25, 0.25]) {
            stream('fuel', [
                [f.x, f.yTop + 0.3, z],
                [f.x, f.yBend, z],
                [f.knee.x, f.knee.y, z],
                [frontFace - 0.2, f.yIn, z],
                [xa, grateY(xa) + 0.18, z * 4],
                [xb, grateY(xb) + 0.2, z * 6]
            ], 16, 0.06, 0.24, 0.7, 0.16);
        }

        // combustion air: drawn in under the grate and up through the fuel bed
        const nAir = 7;
        const ax0 = Math.max(gr.x0, B.xMid) + 0.4;
        for (let i = 0; i < nAir; i++) {
            const x = ax0 + (i * (gx1 - 0.4 - ax0)) / (nAir - 1);
            const y = grateY(x);
            for (const z of [-1.2, 0.0, 1.2]) {
                stream('air', [[x + 0.3, Math.max(B.yFurn + 0.15, y - 1.6), z + 0.3], [x, y - 0.1, z], [x - 0.15, y + 0.9, z * 0.8]], 3, 0.32, 0.18, 0.3, 0.06);
            }
        }

        // generating bank: cold water down the outer downcomer loops, steam/water mix up the riser loops
        for (const z of loopZ) {
            for (const i of [loopN - 1, loopN - 3]) {
                stream('water', bankLoop(-1, i, z), 9, 0.12, 0.2, 0.3, 0);
                stream('water', [...bankLoop(1, i, z)].reverse(), 8, 0.12, 0.16, 0.3, 0, '#cdeeff');
            }
        }
        // furnace water walls: up the tubes, along the top header and back to the steam drum
        for (const z of wallZ) {
            for (const fr of [0.15, 0.5, 0.85]) {
                const x = wx0 + (wx1 - wx0) * fr;
                stream('steam', [[x, hdrBot(x), z], [x, hdrTop(x), z], ...riser(z, 0)], 12, 0.1, 0.2, 0.4, 0);
            }
        }
        // feed water from the water drum to the wall headers and the grate
        for (const pts of feedPaths) stream('water', pts, 8, 0.12, 0.17, 0.3, 0);
        for (const pts of endPipes) stream('water', pts, 6, 0.14, 0.15, 0.22, 0);

        // ---- inside the drums (seen with See-through on)
        for (const dx of [-0.35, 0.3]) {
            stream('water', [[sd.x + dx * sd.r, sd.y - sd.r * 0.5, -D / 2 + 0.3], [sd.x + dx * sd.r, sd.y - sd.r * 0.5, D / 2 - 0.3]], 6, 0.05, 0.16, 0.1, 0.03, '#9ccbff');
        }
        for (const z of [-2.0, -1.0, 1.0, 2.0]) {
            stream('steam', [
                [sd.x - sd.r * 0.55, sdLevel + 0.12, z],
                [sd.x - 0.1, sd.y + sd.r * 0.45, z * 0.4],
                [sd.x, sd.y + sd.r - 0.1, 0]
            ], 5, 0.1, 0.22, 0.3, 0.04);
        }
        for (const [dx, dy] of [[-0.3, 0.2], [0.3, -0.15], [0, -0.35]] as const) {
            stream('water', [[wd.x + dx * wd.r, wd.y + dy * wd.r, D / 2 - 0.4], [wd.x + dx * wd.r, wd.y + dy * wd.r, -D / 2 + 0.4]], 7, 0.06, 0.15, 0.1, 0.03, '#9ccbff');
        }

        // ---- inside the ID fan: gas spirals out of the eye to the scroll outlet
        for (const zf of [-0.22, 0.22]) {
            const pts: Pt[] = [];
            for (let i = 0; i <= 18; i++) {
                const a = Math.PI * 0.6 - i * 0.34;
                const rr = L.idFan.r * (0.2 + (i / 18) * 0.72);
                pts.push([L.idFan.x + Math.cos(a) * rr, L.idFan.y + Math.sin(a) * rr, zf * L.idFan.r]);
            }
            curveStream('flue', pts, 8, 0.28, 0.2, '#d8b48a');
        }

        // ---- dust: carried in with the flue gas, thrown out to the collector wall,
        // down the cone and out through the rotary valve
        const exits: Pt[][] = [[[coneOut.x, coneOut.y + 0.9, 0], [coneOut.x, coneOut.y + 0.02, 0]]];
        for (const z of [-0.25, 0.25]) {
            stream('dust', [
                [B.x0 + 0.9, colIn - 0.1, z],
                [B.x0 - 0.3, colIn - 0.1, z],
                [inEnd, colIn - 0.1, z]
            ], 8, 0.09, 0.13, 0.3, 0.12);
        }
        if (col.kind === 'cyclone') {
            const span = col.yBody - col.yCone;
            const k = (y: number) => Math.max(0, Math.min(1, (col.yBody - y) / span));
            const cx = (y: number) => col.x + col.coneShift * k(y);
            const rWall = (y: number) => (y >= col.yBody ? col.r * 0.9 : 0.16 + (col.r * 0.9 - 0.16) * (1 - k(y)));
            for (const phase of [0.6, 2.7, 4.8]) {
                const pts: Pt[] = [];
                const n = 34;
                for (let i = 0; i <= n; i++) {
                    const t = i / n;
                    const y = colIn - t * (colIn - col.yCone);
                    const a = phase + t * Math.PI * 2 * 4;
                    pts.push([cx(y) + Math.cos(a) * rWall(y), y, Math.sin(a) * rWall(y)]);
                }
                pts.push([coneOut.x, col.yCone - 0.25, 0]);
                curveStream('dust', pts, 16, 0.045, 0.13);
            }
            // gas spiralling down the body and cone
            const rAt = (y: number) => (y >= col.yBody ? col.r * 0.8 : 0.18 + (col.r * 0.8 - 0.18) * (1 - k(y)));
            for (const phase of [0, Math.PI]) {
                const pts: Pt[] = [];
                const n = 30;
                for (let i = 0; i <= n; i++) {
                    const t = i / n;
                    const y = colIn - t * (colIn - col.yCone - 0.2);
                    const a = phase + t * Math.PI * 2 * 3.5;
                    pts.push([cx(y) + Math.cos(a) * rAt(y), y, Math.sin(a) * rAt(y)]);
                }
                curveStream('flue', pts, 9, 0.06, 0.2);
            }
        } else {
            for (const [tx, ty, tz] of boxTubes) {
                stream('dust', [[tx, ty + 0.7, tz], [tx, ty - 0.4, tz], [col.x, col.yCone + 0.1, 0], [coneOut.x, col.yCone - 0.3, 0]], 4, 0.1, 0.13, 0.4, 0.06);
                stream('flue', [[tx, col.yBody + 2.6, tz], [tx, ty + 0.7, tz]], 3, 0.14, 0.17, 0.1, 0.04);
            }
        }
        for (const e of exits) stream('dust', e, 8, 0.1, 0.13, 0.25, 0.04);

        // steam outlet
        stream('steam', [...steamPath, [steamTip.x, steamTip.y, 0]], 14, 0.16, 0.24, 0.3, 0.0);
        // water-cooled grate: water through the tubes under the bars
        if (type === 'fixed_water_cooled') {
            const w = D - 0.4;
            for (const fr of [0.12, 0.37, 0.62, 0.87]) {
                const x = gr.x0 + (gr.x1 - gr.x0) * fr;
                stream('water', [[x, grateY(x) - 0.17, w / 2 + 0.15], [x, grateY(x) - 0.17, -w / 2 - 0.15]], 8, 0.18, 0.16, 0.1, 0);
            }
        }
        // ash falling from the grate into the pits, and from the collector
        L.ashPits.forEach((pit) => {
            for (const z of [-0.6, 0.6]) {
                stream('ash', [[pit.x + z * 0.3, grateY(pit.x) - 0.25, z], [pit.x, 0.15, z * 0.6]], 4, 0.22, 0.16, 0.1, 0.22);
            }
        });
        if (L.sunkenPit) {
            const p = L.sunkenPit;
            const cxp = (p.x0 + p.x1) / 2;
            for (const z of [-0.6, 0.6]) {
                stream('ash', [[cxp + z * 0.6, grateY(cxp) - 0.2, z], [(p.xb0 + p.xb1) / 2 + z * 0.3, B.yFurn - p.depth + 0.12, z * 0.6]], 5, 0.2, 0.16, 0.1, 0.22);
            }
        }
        if (ashOut) stream('ash', [[gr.x1 - 0.2, grateY(gr.x1) + 0.1, 0], [B.x1 + 0.4, Math.max(ashOut[1] + 0.6, gyLow - 0.2), 0], ashOut], 5, 0.2, 0.16, 0.3, 0.12);
    }
    const TAIL = 2;
    const flowCount = streams.reduce((a, s) => a + s.count, 0) * (TAIL + 1);
    const flows = new Particles(flowCount, dot, true);
    root.add(flows.points);

    // ------------------------------------------------- fire
    const len = gr.x1 - gr.x0;
    const bedY = (x: number) => grateY(x) + 0.12;
    const flameTop = Math.min(roofLow - 1.5, gyTop + (roofLow - B.yFurn) * 0.55);
    // the flames stay over the part of the grate inside the furnace
    const fx0 = Math.max(gr.x0, B.xMid + 0.15);
    const fx1 = Math.min(gr.x1, frontIn - 0.1);
    const fLen = fx1 - fx0;
    const fireW = D - 0.8;

    // glowing coal bed lying on the grate
    const ember = emberTexture();
    disposables.push(ember);
    ember.repeat.set(Math.max(1, len / 2.5), 1);
    const bedMat = new THREE.MeshStandardMaterial({ color: '#4a4e54', emissive: '#ffffff', emissiveMap: ember, emissiveIntensity: 0.45, roughness: 1, metalness: 0 });
    {
        const holder = new THREE.Group();
        holder.position.set((gr.x0 + gr.x1) / 2, (gr.y0 + gr.y1) / 2 + 0.1, 0);
        holder.rotation.z = Math.atan2(gr.y1 - gr.y0, len);
        const bed = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(len, gr.y1 - gr.y0) - 0.2, fireW + 0.3), bedMat);
        bed.rotation.x = -Math.PI / 2;
        bed.userData.fx = true;
        holder.add(bed);
        root.add(holder);
    }

    // flame tongues: particles gather round a handful of anchors that sway together
    const TONGUES = 12;
    const tongues = Array.from({ length: TONGUES }, (_, i) => ({
        x: fx0 + 0.35 + ((i + 0.5) / TONGUES) * (fLen - 0.7) + (Math.random() - 0.5) * 0.3,
        z: (Math.random() - 0.5) * fireW,
        h: 0.55 + Math.random() * 0.45,
        seed: Math.random() * 10
    }));
    const FLAME = 300;
    const GLOW = 46;
    const fire = new Particles(FLAME + GLOW, soft, true);
    root.add(fire.points);
    type Flame = { life: number; speed: number; t: number; dx: number; dz: number; seed: number };
    const flames: Flame[] = Array.from({ length: FLAME }, () => ({ life: Math.random(), speed: 1, t: 0, dx: 0, dz: 0, seed: 0 }));
    const resetFlame = (s: Flame) => {
        s.t = Math.floor(Math.random() * TONGUES);
        s.dx = (Math.random() - 0.5) * 0.9;
        s.dz = (Math.random() - 0.5) * 0.9;
        s.speed = 0.7 + Math.random() * 0.7;
        s.seed = Math.random() * 10;
    };
    flames.forEach(resetFlame);
    const glows = Array.from({ length: GLOW }, () => ({ x: fx0 + Math.random() * fLen, z: (Math.random() - 0.5) * fireW, seed: Math.random() * 10 }));

    // embers: bright sparks thrown up by the fire
    const EMBERS = 90;
    const embers = new Particles(EMBERS, dot, true);
    root.add(embers.points);
    type Ember = { life: number; dur: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; seed: number };
    const emberState: Ember[] = Array.from({ length: EMBERS }, () => ({ life: Math.random(), dur: 2, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, seed: 0 }));
    const resetEmber = (e: Ember) => {
        e.x = fx0 + 0.3 + Math.random() * (fLen - 0.6);
        e.z = (Math.random() - 0.5) * fireW;
        e.y = bedY(e.x);
        e.vx = (Math.random() - 0.5) * 0.5;
        e.vz = (Math.random() - 0.5) * 0.4;
        e.vy = 1.4 + Math.random() * 2.2;
        e.dur = 1.2 + Math.random() * 1.8;
        e.seed = Math.random() * 10;
    };
    emberState.forEach((e) => {
        resetEmber(e);
        e.y += e.vy * e.life * e.dur * 0.6;
    });

    const fireLight = new THREE.PointLight('#ff7a1a', 30, 9, 1.6);
    fireLight.position.set((fx0 + fx1) / 2, gyTop + 1.4, 0.5);
    root.add(fireLight);
    const fireLight2 = new THREE.PointLight('#ff9a3a', 14, 7, 1.8);
    fireLight2.position.set(fx0 + fLen * 0.25, gyTop + 0.8, -0.8);
    root.add(fireLight2);

    // ------------------------------------------------- smoke & steam plumes
    const SMOKE = 130;
    const smoke = new Particles(SMOKE, cloud, false);
    root.add(smoke.points);
    const smokeState = Array.from({ length: SMOKE }, (_, i) => ({ life: i / SMOKE, seed: Math.random() * 10, spin: (Math.random() - 0.5) * 1.6 }));
    const stackTop = new THREE.Vector3(ch.x, ch.top + 0.1, 0);

    const PLUME = 46;
    const plume = new Particles(PLUME, cloud, false);
    root.add(plume.points);
    const plumeState = Array.from({ length: PLUME }, (_, i) => ({ life: i / PLUME, seed: Math.random() * 10, spin: (Math.random() - 0.5) * 2 }));

    // chimney: smoke climbing the inside of the stack (hidden by the steel until See-through is on)
    const STACK = 44;
    const stackSmoke = new Particles(STACK, cloud, false);
    root.add(stackSmoke.points);
    const stackState = Array.from({ length: STACK }, (_, i) => ({ life: i / STACK, seed: Math.random() * 10, spin: (Math.random() - 0.5) * 1.4 }));
    const stackBase = yStackIn;

    // water held in the drums (visible with See-through on)
    const waterGlass = new THREE.MeshBasicMaterial({ color: '#2f86f0', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    const surfaceGlass = new THREE.MeshBasicMaterial({ color: '#a9d6ff', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    disposables.push(waterGlass, surfaceGlass);
    {
        // steam drum: part full, level just under the centre line
        const ri = sd.r * 0.92;
        const yl = sdLevel - sd.y;
        const xh = Math.sqrt(Math.max(0.0001, ri * ri - yl * yl));
        const th = Math.atan2(yl, xh);
        const shape = new THREE.Shape();
        shape.moveTo(xh, yl);
        shape.absarc(0, 0, ri, th, -Math.PI - th, true);
        shape.lineTo(xh, yl);
        const len = D + 0.1;
        const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 36 });
        geo.translate(0, 0, -len / 2);
        const water = new THREE.Mesh(geo, waterGlass);
        water.position.set(sd.x, sd.y, 0);
        water.renderOrder = 1;
        const surf = new THREE.Mesh(new THREE.PlaneGeometry(xh * 2, len), surfaceGlass);
        surf.rotation.x = -Math.PI / 2;
        surf.position.set(sd.x, sdLevel, 0);
        surf.renderOrder = 1;
        root.add(water, surf);
        // water drum: full
        const wLen = D - 0.5;
        const wGeo = new THREE.CylinderGeometry(wd.r * 0.9, wd.r * 0.9, wLen, 36);
        wGeo.rotateX(Math.PI / 2);
        const wWater = new THREE.Mesh(wGeo, waterGlass);
        wWater.position.set(wd.x, wd.y, 0);
        wWater.renderOrder = 1;
        root.add(wWater);
    }

    // Every part of the plant is grey: tinted glass with See-through on (so the
    // fire, flows and water inside show), plain grey steel with it off. Only the
    // fire, the flows and the water in the drums keep their colour.
    const edgeMat = new THREE.LineBasicMaterial({ color: '#a9c1d8', transparent: true, opacity: 0.4, depthWrite: false });
    disposables.push(edgeMat);
    {
        root.updateMatrixWorld(true);
        const targets: THREE.Mesh[] = [];
        root.traverse((o) => {
            const m = o as THREE.Mesh;
            if ((o as THREE.LineSegments).isLineSegments) (o as THREE.LineSegments).material = edgeMat;
            else if (m.isMesh && !m.userData.fx && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) targets.push(m);
        });
        const sphere = new THREE.Sphere();
        const hsl = { h: 0, s: 0, l: 0 };
        const edgeGeos = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
        const made = new Map<string, THREE.MeshStandardMaterial>();
        for (const m of targets) {
            const src = m.material as THREE.MeshStandardMaterial;
            if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
            sphere.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
            const r = sphere.radius;
            // big shells are faint, small fittings a bit denser so they still read
            const op: number = m.userData.op ?? (r > 2 ? 0.12 : r > 1.2 ? 0.18 : r > 0.5 ? 0.28 : 0.42);
            src.color.getHSL(hsl);
            const tone = Math.round(hsl.l * 10) / 10; // keeps light and dark parts apart, without colour
            const key = `${tone}:${op}`;
            let mat = made.get(key);
            if (!mat) {
                mat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.35, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide });
                mat.userData.skin = { tone, op };
                made.set(key, mat);
                disposables.push(mat);
            }
            m.material = mat;
            m.castShadow = false;
            // outline the hard edges, like a wire-frame drawing
            if (!(m as THREE.InstancedMesh).isInstancedMesh && m.geometry.attributes.position.count < 4000) {
                let eg = edgeGeos.get(m.geometry);
                if (!eg) {
                    eg = new THREE.EdgesGeometry(m.geometry, 28);
                    edgeGeos.set(m.geometry, eg);
                    disposables.push(eg);
                }
                const line = new THREE.LineSegments(eg, edgeMat);
                line.raycast = () => {};
                m.add(line);
            }
        }
    }

    // -------------------------------------------- pickables & highlight
    for (const u of units.values()) {
        if (!u.section) continue;
        u.object.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.userData.unitId = u.id;
            m.userData.section = u.section;
            const src = m.material as THREE.MeshStandardMaterial;
            if (src && (src as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                const own = src.clone();
                own.userData.baseEmissive = own.emissive.clone();
                own.userData.baseIntensity = own.emissiveIntensity;
                m.material = own;
                pickables.push(m);
            }
        });
    }

    const HL = new THREE.Color('#2f8fff');
    const HL_STRONG = new THREE.Color('#3aa0ff');
    function setHighlight(sections: Set<string>, strong: Set<string>) {
        for (const m of pickables) {
            const mat = m.material as THREE.MeshStandardMaterial;
            const key = m.userData.section as string;
            if (strong.has(key)) {
                mat.emissive.copy(HL_STRONG);
                mat.emissiveIntensity = 0.3;
            } else if (sections.has(key)) {
                mat.emissive.copy(HL);
                mat.emissiveIntensity = 0.18;
            } else {
                mat.emissive.copy(mat.userData.baseEmissive as THREE.Color);
                mat.emissiveIntensity = mat.userData.baseIntensity as number;
            }
        }
    }

    function unitBounds(unitId: string): THREE.Box3 {
        const u = units.get(unitId);
        const b = new THREE.Box3();
        if (!u) return b;
        u.object.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) b.expandByObject(m);
        });
        return b;
    }

    function sectionBounds(key: string, whole = false): THREE.Box3 {
        const b = new THREE.Box3();
        for (const u of units.values()) if (u.section === key && (whole || u.focus !== false)) b.union(unitBounds(u.id));
        return b;
    }

    // ------------------------------------------- dissect (clipping plane)
    const bounds = new THREE.Box3();
    for (const u of units.values()) bounds.union(unitBounds(u.id));
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e5);
    root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!(m.isMesh || (o as THREE.LineSegments).isLineSegments)) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) if (mat && !(mat as THREE.ShaderMaterial).isShaderMaterial) mat.clippingPlanes = [clipPlane];
    });
    function setClip(mode: ClipMode, t: number) {
        const k = Math.max(0, Math.min(1, t));
        if (k <= 0) {
            clipPlane.constant = 1e5;
            return;
        }
        if (mode === 'front') {
            clipPlane.normal.set(0, 0, -1);
            clipPlane.constant = bounds.max.z + 0.05 - k * (bounds.max.z - bounds.min.z);
        } else {
            clipPlane.normal.set(0, -1, 0);
            clipPlane.constant = bounds.max.y + 0.05 - k * (bounds.max.y - 0.3);
        }
    }
    const isVisiblePoint = (p: THREE.Vector3) => clipPlane.distanceToPoint(p) >= 0;

    // ---------------------------------------------- section boxes
    const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    const boxFill = new THREE.BoxGeometry(1, 1, 1);
    disposables.push(boxEdges, boxFill);
    const sectionBoxes = new Map<string, { group: THREE.Group; line: THREE.LineBasicMaterial; fill: THREE.MeshBasicMaterial }>();
    for (const key of Object.keys(SECTION_COLORS)) {
        const b = sectionBounds(key, true);
        if (b.isEmpty()) continue;
        b.expandByScalar(0.18);
        const color = SECTION_COLORS[key];
        const line = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7, depthTest: false });
        const fill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.04, depthWrite: false });
        const g = new THREE.Group();
        const l = new THREE.LineSegments(boxEdges, line);
        l.renderOrder = 20;
        g.add(l, new THREE.Mesh(boxFill, fill));
        b.getCenter(g.position);
        b.getSize(g.scale);
        g.visible = false;
        root.add(g);
        sectionBoxes.set(key, { group: g, line, fill });
    }
    function setSectionBoxes(on: boolean, selected: string | null) {
        for (const [key, b] of sectionBoxes) {
            b.group.visible = on;
            const sel = key === selected;
            b.line.opacity = sel ? 1 : selected ? 0.35 : 0.7;
            b.fill.opacity = sel ? 0.1 : 0.04;
        }
    }

    // ----------------------------------------------- see-through
    const skinMats = new Set<THREE.MeshStandardMaterial>();
    root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat?.userData?.skin) skinMats.add(mat);
    });
    let seeOn = true;
    let skinDark = true;
    for (const o of wallArt) o.visible = !seeOn;
    function applySkin() {
        for (const mat of skinMats) {
            const { tone, op } = mat.userData.skin as { tone: number; op: number };
            // glass: pale on the dark stage, darker on the light one; solid: mid grey steel
            const l = seeOn ? (skinDark ? 0.6 + tone * 0.28 : 0.28 + tone * 0.25) : 0.42 + tone * 0.34;
            mat.color.setHSL(0.58, 0.06, l);
            mat.transparent = seeOn;
            mat.opacity = seeOn ? op : 1;
            mat.depthWrite = !seeOn;
            mat.side = seeOn ? THREE.DoubleSide : THREE.FrontSide;
            mat.roughness = seeOn ? 0.35 : 0.55;
            mat.needsUpdate = true;
        }
        edgeMat.color.set(skinDark ? '#a9c1d8' : '#4f5d6b');
        edgeMat.opacity = seeOn ? (skinDark ? 0.4 : 0.45) : 0.18;
    }
    function setSeeThrough(on: boolean) {
        seeOn = on;
        applySkin();
        for (const o of wallArt) o.visible = !on;
    }

    // ---------------------------------------------- flows on/off + theme
    // every flow starts off; the toolbar's Flows menu turns them on
    const flowOn: Record<FlowKind, boolean> = { fuel: false, flame: false, flue: false, air: false, water: false, steam: false, ash: false, dust: false };
    function setFlowVisible(kind: FlowKind, on: boolean) {
        flowOn[kind] = on;
        if (kind === 'flame') {
            fireLight.visible = fireLight2.visible = on;
            if (!on) {
                fire.hide();
                embers.hide();
            }
            bedMat.emissiveIntensity = on ? 0.6 : 0.45;
        }
        if (kind === 'flue' && !on) {
            smoke.hide();
            stackSmoke.hide();
        }
        if (kind === 'steam' && !on) plume.hide();
    }

    let dark = true;
    const smokeNear = new THREE.Color();
    const smokeFar = new THREE.Color();
    const plumeCol = new THREE.Color();
    function setTheme(isDark: boolean) {
        dark = isDark;
        skinDark = isDark;
        applySkin();
        flows.setAdditive(isDark);
        smokeNear.set(isDark ? '#6f757c' : '#8d949c');
        smokeFar.set(isDark ? '#c9cfd6' : '#c3c9d0');
        plumeCol.set(isDark ? '#eef6ff' : '#b9c7d6');
    }
    setTheme(true);

    // ---------------------------------------------------------- update
    const tmp = new THREE.Vector3();
    const cFire = [new THREE.Color('#fff6d0'), new THREE.Color('#ffc240'), new THREE.Color('#ff7a1a'), new THREE.Color('#d8340c'), new THREE.Color('#4a1206')];
    const cGlow = new THREE.Color('#ff6a18');
    const cTmp = new THREE.Color();
    const cEmber = new THREE.Color();
    const tailCol = new THREE.Color();

    // the ID fan only turns while the flue gas flow is on (it is what moves the gas)
    let fanAngle = 0;
    tickers.push((t, dt) => {
        if (flowOn.flue) fanAngle -= dt * 9;
        for (const imp of fanImpellers) imp.rotation.z = fanAngle;
        for (const a of grateAnim) {
            const s = Math.sin(t * a.freq * Math.PI * 2 + a.phase);
            a.obj.position.copy(a.base).addScaledVector(a.dir, s * a.amp);
        }
        // the fuel bed slowly churns (and flickers a little while the flame is on)
        ember.offset.x = (t * 0.015) % 1;
        if (flowOn.flame) bedMat.emissiveIntensity = 0.6 + Math.sin(t * 5.3) * 0.06 + Math.sin(t * 13.1) * 0.03;
    });

    function update(time: number, dt: number, pixelScale: number) {
        dt = Math.max(0, dt);
        for (const tk of tickers) tk(time, dt);

        // flows (with fading tails)
        let i = 0;
        for (const s of streams) {
            const on = flowOn[s.kind];
            const pathLen = s.samples.length;
            const step = 0.9 / Math.max(8, pathLen);
            for (let k = 0; k < s.count; k++) {
                const u0 = s.offset + k / s.count + time * s.speed;
                for (let j = 0; j <= TAIL; j++) {
                    if (!on) {
                        flows.alpha[i++] = 0;
                        continue;
                    }
                    const u = u0 - j * step * (s.speed > 0.1 ? 1.6 : 1);
                    sampleAt(s.samples, u, tmp);
                    if (s.jitter) {
                        tmp.x += Math.sin(k * 12.9 + time * 2) * s.jitter;
                        tmp.y += Math.cos(k * 7.3 + time * 2.3) * s.jitter;
                        tmp.z += Math.sin(k * 3.1 + time * 1.7) * s.jitter;
                    }
                    const frac = ((u % 1) + 1) % 1;
                    const fade = Math.min(1, frac * 8, (1 - frac) * 8);
                    const tailK = 1 - j / (TAIL + 1);
                    const pulse = 0.9 + 0.1 * Math.sin(time * 6 + k * 1.7);
                    tailCol.copy(s.color);
                    if (s.kind === 'ash' && !dark) tailCol.multiplyScalar(0.7);
                    flows.set(i++, tmp, tailCol, s.size * (0.55 + 0.45 * tailK) * pulse, (dark ? 0.9 : 0.85) * fade * tailK * tailK);
                }
            }
        }
        flows.commit(pixelScale);

        // fire: tongues + base glow
        if (flowOn.flame) {
            for (let k = 0; k < FLAME; k++) {
                const s = flames[k];
                s.life += dt * s.speed * 0.85;
                if (s.life >= 1) {
                    s.life -= 1;
                    resetFlame(s);
                }
                const l = Math.min(0.999, Math.max(0, s.life));
                const tg = tongues[s.t];
                const floor = bedY(tg.x);
                const top = floor + (flameTop - floor) * tg.h;
                const y = floor + l * (top - floor);
                // the tongue narrows as it rises and the whole tongue sways
                const taper = 1 - l * 0.75;
                const sway = Math.sin(time * 2.3 + tg.seed + l * 2.5) * 0.35 * l + Math.sin(time * 7 + s.seed) * 0.06;
                tmp.set(tg.x + s.dx * taper + sway, y, tg.z + s.dz * taper + Math.cos(time * 1.9 + tg.seed) * 0.2 * l);
                const ci = Math.min(3.999, l * 4);
                const ia = Math.floor(ci);
                cTmp.copy(cFire[ia]).lerp(cFire[ia + 1], ci - ia);
                const flick = 0.85 + 0.25 * Math.sin(time * 11 + s.seed * 3);
                const size = (1.25 - l * 0.75) * flick;
                const alpha = Math.pow(Math.sin(Math.PI * Math.min(1, l * 1.1)), 0.8) * (0.75 - l * 0.25);
                fire.set(k, tmp, cTmp, size, alpha);
            }
            for (let k = 0; k < GLOW; k++) {
                const g = glows[k];
                tmp.set(g.x, bedY(g.x) + 0.25 + Math.sin(time * 3 + g.seed) * 0.08, g.z);
                fire.set(FLAME + k, tmp, cGlow, 1.6 + Math.sin(time * 4 + g.seed) * 0.3, 0.16 + Math.sin(time * 6.5 + g.seed) * 0.05);
            }
            fire.commit(pixelScale);

            for (let k = 0; k < EMBERS; k++) {
                const e = emberState[k];
                e.life += dt / e.dur;
                if (e.life >= 1) {
                    e.life = 0;
                    resetEmber(e);
                }
                e.vx += Math.sin(time * 3 + e.seed) * 0.8 * dt;
                e.vy *= 1 - 0.35 * dt;
                e.x += e.vx * dt;
                e.y = Math.min(flameTop + 1.2, e.y + e.vy * dt);
                e.z += e.vz * dt;
                tmp.set(e.x, e.y, e.z);
                const tw = 0.6 + 0.4 * Math.sin(time * 25 + e.seed * 7);
                cEmber.setRGB(1, 0.55 + 0.35 * (1 - e.life), 0.15 * (1 - e.life));
                embers.set(k, tmp, cEmber, 0.09 + 0.06 * (1 - e.life), (1 - e.life) * tw);
            }
            embers.commit(pixelScale);
            fireLight.intensity = 26 + Math.sin(time * 13) * 5 + Math.sin(time * 7.3) * 3 + Math.sin(time * 23) * 1.5;
            fireLight2.intensity = 12 + Math.sin(time * 9.1 + 1) * 3 + Math.sin(time * 17) * 1.5;
        }

        // chimney smoke: billowing puffs that drift with the wind
        if (flowOn.flue) {
            for (let k = 0; k < SMOKE; k++) {
                const s = smokeState[k];
                s.life += dt * 0.16;
                if (s.life >= 1) {
                    s.life -= 1;
                    s.seed = Math.random() * 10;
                }
                const l = s.life;
                const rise = 1 - Math.pow(1 - l, 1.6);
                tmp.set(
                    stackTop.x + l * l * 3.2 + Math.sin(time * 0.7 + s.seed) * 0.45 * l + Math.sin(time * 1.9 + s.seed * 2) * 0.12,
                    stackTop.y + rise * 7.5,
                    Math.cos(time * 0.55 + s.seed) * 0.55 * l
                );
                cTmp.copy(smokeNear).lerp(smokeFar, Math.min(1, l * 1.4));
                const a = Math.min(1, l * 10) * Math.pow(1 - l, 1.3) * (dark ? 0.55 : 0.42);
                smoke.set(k, tmp, cTmp, 0.8 + rise * 5.2, a, s.seed + time * s.spin * 0.3);
            }
            smoke.commit(pixelScale);
        }

        // smoke climbing inside the chimney
        if (flowOn.flue) {
            const top = ch.top;
            for (let k = 0; k < STACK; k++) {
                const s = stackState[k];
                s.life += dt * 0.2;
                if (s.life >= 1) {
                    s.life -= 1;
                    s.seed = Math.random() * 10;
                }
                const l = s.life;
                tmp.set(
                    L.chimney.x + Math.sin(time * 0.9 + s.seed) * L.chimney.r * 0.35,
                    stackBase + l * (top - stackBase),
                    Math.cos(time * 0.8 + s.seed * 1.7) * L.chimney.r * 0.35
                );
                cTmp.copy(smokeNear).lerp(smokeFar, l * 0.6);
                stackSmoke.set(k, tmp, cTmp, L.chimney.r * (1.3 + l * 0.8), Math.min(1, l * 8, (1 - l) * 6) * (dark ? 0.5 : 0.42), s.seed + time * s.spin * 0.3);
            }
            stackSmoke.commit(pixelScale);
        }

        // steam released at the steam outlet
        if (flowOn.steam) {
            for (let k = 0; k < PLUME; k++) {
                const s = plumeState[k];
                s.life += dt * 0.45;
                if (s.life >= 1) {
                    s.life -= 1;
                    s.seed = Math.random() * 10;
                }
                const l = s.life;
                tmp.set(
                    steamTip.x + 0.3 + l * 1.6 + Math.sin(time * 1.3 + s.seed) * 0.15 * l,
                    steamTip.y + l * l * 2.2,
                    Math.cos(time + s.seed) * 0.3 * l
                );
                plume.set(k, tmp, plumeCol, 0.35 + l * 2.2, Math.min(1, l * 8) * (1 - l) * 0.5, s.seed + time * s.spin * 0.4);
            }
            plume.commit(pixelScale);
        }
    }

    function dispose() {
        root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.geometry) m.geometry.dispose();
            const mat = m.material as THREE.Material | THREE.Material[] | undefined;
            if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
            else mat?.dispose();
        });
        for (const d of disposables) d.dispose();
    }

    return {
        root,
        pickables,
        units,
        labels,
        fireLight,
        bounds,
        setHighlight,
        unitBounds,
        sectionBounds,
        setFlowVisible,
        setClip,
        isVisiblePoint,
        setSectionBoxes,
        setSeeThrough,
        setTheme,
        update,
        dispose
    };
}