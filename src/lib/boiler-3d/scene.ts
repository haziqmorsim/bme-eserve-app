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

/** Round cyclone collector (fixed, water cooled and reciprocating grates). */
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
    /** bottom of the cone */
    yCone: number;
    /** sideways offset of the cone outlet (the drawings pull it to the left) */
    coneShift: number;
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
    /** intermediate frame beams on the body */
    beams: number[];
    inletY: number;
};

type Layout = {
    chimney: { x: number; h: number; r: number };
    /** fixed grates: the ladder on the left of the chimney climbs to a platform at this height */
    ladder?: number;
    idFan: { x: number; y: number; r: number };
    /** belt-driven motor beside the ID fan, seen end-on */
    idMotor: { x: number; y: number; r: number };
    /**
     * ID fan outlet -> chimney: a straight piece of `straight` length leaves the fan scroll low
     * on its left side (hFan tall), then a transition widens to the chimney (hStack tall).
     * Both share the level bottom edge yLo.
     */
    stackDuct: { yLo: number; hFan: number; hStack: number; straight: number };
    /** duct from the collector outlet (left side of the collector) over and down into the ID fan */
    fanDuct: { y: number; r: number };
    collector: CycloneCollector | BoxCollector;
    airLocks: XY[];
    /** yBank: underside of the generating bank; yFurn: bottom of the furnace walls */
    boiler: { x0: number; xMid: number; x1: number; yBank: number; yFurn: number; y1: number; depth: number };
    steamDrum: { x: number; y: number; r: number };
    waterDrum: { x: number; y: number; r: number };
    /**
     * arrow: up from the drum, then along to a stop valve and the outlet arrow.
     * header: an inverted U from the drum down onto a steam main running along the roof.
     */
    steamOut: { kind: 'arrow'; up: number; run: number } | { kind: 'header'; up: number; run: number; headerY: number; headerEnd: number };
    hoppers: { x: number; yTop: number; h: number; w: number }[];
    /** top of the grate bars at its left (x0, y0) and right (x1, y1) ends */
    grate: { x0: number; y0: number; x1: number; y1: number };
    /** ash pits standing on the floor under the grate (h = height of their rim) */
    ashPits: { x: number; w: number; h: number }[];
    /** fixed grates: the furnace stands on a foundation with the ash pit sunk into it */
    sunkenPit?: { x0: number; x1: number; xb0: number; xb1: number; depth: number };
    fuel: { x: number; yTop: number; yBend: number; yIn: number };
    vgMotor?: XY;
    hydraulic?: XY;
    /** water pipes from the water drum down to the grate */
    feedPipes?: boolean;
    /** the equipment under the fuel supply, outside the front wall */
    grateEnd?: 'housing' | 'chute';
};

const FIXED: Layout = {
    chimney: { x: -14.2, h: 12.8, r: 0.84 },
    ladder: 6.3,
    idFan: { x: -10.05, y: 2.7, r: 1.3 },
    idMotor: { x: -8.75, y: 0.5, r: 0.36 },
    stackDuct: { yLo: 1.0, hFan: 1.3, hStack: 2.65, straight: 0.8 },
    fanDuct: { y: 8.9, r: 0.62 },
    collector: { kind: 'cyclone', x: -6.25, r: 1.05, yTop: 9.55, hoodTop: 10.6, yBody: 6.5, yCone: 2.5, coneShift: -0.55, inletY: 9.0 },
    airLocks: [{ x: -6.8, y: 0.85 }, { x: -5.75, y: 0.85 }],
    boiler: { x0: -5.0, xMid: -0.25, x1: 4.4, yBank: 2.3, yFurn: 0.65, y1: 11.3, depth: 5 },
    steamDrum: { x: -2.55, y: 10.55, r: 0.9 },
    waterDrum: { x: -2.55, y: 2.75, r: 0.72 },
    steamOut: { kind: 'arrow', up: 1.25, run: 1.5 },
    hoppers: [
        { x: -3.7, yTop: 2.3, h: 1.25, w: 1.5 },
        { x: -1.45, yTop: 2.3, h: 1.25, w: 1.4 }
    ],
    grate: { x0: -0.1, y0: 1.5, x1: 4.1, y1: 1.5 },
    ashPits: [],
    sunkenPit: { x0: 0.2, x1: 3.85, xb0: 0.6, xb1: 2.4, depth: 0.55 },
    fuel: { x: 5.75, yTop: 8.1, yBend: 4.5, yIn: 3.1 }
};

const LAYOUTS: Record<GrateType, Layout> = {
    fixed: FIXED,
    // same plant as the fixed grate; only the grate itself differs (water tubes under the bars)
    fixed_water_cooled: FIXED,
    reciprocating: {
        chimney: { x: -14.35, h: 14.4, r: 0.99 },
        idFan: { x: -9.6, y: 2.2, r: 1.4 },
        idMotor: { x: -7.8, y: 0.4, r: 0.34 },
        stackDuct: { yLo: 0.57, hFan: 1.75, hStack: 3.5, straight: 0.9 },
        fanDuct: { y: 10.85, r: 0.7 },
        collector: { kind: 'cyclone', x: -5.6, r: 1.05, yTop: 12.25, hoodTop: 13.5, yBody: 8.2, yCone: 4.9, coneShift: -0.3, inletY: 11.6 },
        airLocks: [{ x: -6.3, y: 2.25 }, { x: -6.3, y: 1.3 }],
        boiler: { x0: -4.4, xMid: -0.25, x1: 4.0, yBank: 5.2, yFurn: 0.8, y1: 13.4, depth: 5 },
        steamDrum: { x: -2.3, y: 13.45, r: 0.68 },
        waterDrum: { x: -2.3, y: 5.4, r: 0.57 },
        steamOut: { kind: 'header', up: 0.85, run: 1.35, headerY: 14.15, headerEnd: 0.8 },
        hoppers: [
            { x: -3.42, yTop: 5.2, h: 1.3, w: 1.2 },
            { x: -1.15, yTop: 5.2, h: 1.3, w: 1.2 }
        ],
        grate: { x0: -0.15, y0: 2.25, x1: 3.85, y1: 1.3 },
        ashPits: [
            { x: 0.34, w: 1.28, h: 0.72 },
            { x: 1.79, w: 1.28, h: 0.72 },
            { x: 3.26, w: 1.28, h: 0.72 }
        ],
        fuel: { x: 5.5, yTop: 9.2, yBend: 5.3, yIn: 4.3 },
        hydraulic: { x: -1.4, y: 1.15 },
        feedPipes: true,
        grateEnd: 'housing'
    },
    vibrating: {
        chimney: { x: -15.1, h: 14.6, r: 1.0 },
        idFan: { x: -10.35, y: 2.35, r: 1.58 },
        idMotor: { x: -7.75, y: 0.5, r: 0.3 },
        stackDuct: { yLo: 0.28, hFan: 2.9, hStack: 4.0, straight: 0.8 },
        fanDuct: { y: 7.4, r: 0.8 },
        collector: { kind: 'box', x: -4.45, w: 3.0, d: 3.2, yTop: 13.1, hoodTop: 14.2, yBody: 4.85, yCone: 2.6, beams: [10.5, 7.87], inletY: 11.5 },
        airLocks: [{ x: -5.1, y: 1.15 }, { x: -5.1, y: 0.4 }],
        boiler: { x0: -2.9, xMid: 1.35, x1: 6.5, yBank: 4.85, yFurn: 0.85, y1: 14.2, depth: 5 },
        steamDrum: { x: -0.8, y: 14.6, r: 0.75 },
        waterDrum: { x: -0.8, y: 5.4, r: 0.55 },
        steamOut: { kind: 'arrow', up: 0.45, run: 1.0 },
        hoppers: [
            { x: -1.8, yTop: 4.85, h: 1.0, w: 1.25 },
            { x: 0.2, yTop: 4.85, h: 1.0, w: 1.25 }
        ],
        grate: { x0: 0.2, y0: 2.9, x1: 6.35, y1: 1.8 },
        ashPits: [
            { x: 1.7, w: 1.75, h: 0.75 },
            { x: 3.7, w: 1.65, h: 0.75 },
            { x: 5.5, w: 1.45, h: 0.75 }
        ],
        fuel: { x: 7.8, yTop: 10.6, yBend: 7.0, yIn: 4.9 },
        vgMotor: { x: -0.2, y: 1.55 },
        feedPipes: true,
        grateEnd: 'chute'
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
    const sd = L.steamDrum;
    const wd = L.waterDrum;
    const col = L.collector;
    const SD = L.stackDuct;
    const isFixed = type === 'fixed' || type === 'fixed_water_cooled';

    // ---------------------------------------------------------------- chimney
    {
        // the stack belongs to the Fan & Pump section (the ID fan discharges into it)
        const g = unit('chimney', 'fan_pump', false);
        const ch = L.chimney;
        const steel = std(C.steel, { metalness: 0.55, roughness: 0.4 });
        g.add(at(cylY(ch.r * 1.35, 0.35, std(C.steelDark)), ch.x, 0));
        g.add(at(cylY(ch.r, ch.h, steel, 36), ch.x, 0.35));
        // band rings like the drawing
        for (const f of [0.35, 0.7]) {
            const ring = mesh(new THREE.TorusGeometry(ch.r * 1.01, 0.05, 8, 40), std(C.steelDark));
            ring.rotation.x = Math.PI / 2;
            g.add(at(ring, ch.x, 0.35 + ch.h * f));
        }
        const lip = mesh(new THREE.TorusGeometry(ch.r * 1.05, 0.09, 10, 40), std(C.steelDark));
        lip.rotation.x = Math.PI / 2;
        g.add(at(lip, ch.x, 0.35 + ch.h));
        // access door at the foot
        g.add(at(box(0.5, 0.8, 0.08, std(C.steelDark)), ch.x, 1.2, ch.r * 0.98));
        // fixed grates: a ladder up the left of the stack to a railed platform, as in the drawing
        if (L.ladder) {
            const red = std(C.frame);
            const top = L.ladder;
            const xs = ch.x - ch.r; // the stack's left face
            const r1 = xs - 0.15;
            const r2 = xs - 0.45;
            for (const x of [r1, r2]) g.add(at(box(0.06, top + 0.95, 0.06, red), x, (top + 0.95) / 2));
            for (let y = 0.35; y < top - 0.1; y += 0.35) g.add(at(box(0.3, 0.04, 0.04, red), (r1 + r2) / 2, y));
            for (let y = 1.5; y < top; y += 2.2) g.add(at(box(0.2, 0.05, 0.05, red), xs - 0.08, y));
            const pw = 1.15;
            const pd = 1.5;
            g.add(at(box(pw, 0.08, pd, red), xs - pw / 2, top));
            const rail = top + 0.9;
            for (const z of [-pd / 2, pd / 2]) {
                g.add(at(box(pw, 0.05, 0.05, red), xs - pw / 2, rail, z));
                g.add(at(box(pw, 0.04, 0.04, red), xs - pw / 2, top + 0.45, z));
                for (let i = 0; i <= 5; i++) g.add(at(box(0.04, 0.9, 0.04, red), xs - (i * pw) / 5, top + 0.45, z));
            }
            g.add(at(box(0.05, 0.05, pd, red), xs - pw, rail));
            g.add(at(box(0.04, 0.04, pd, red), xs - pw, top + 0.45));
            for (let i = 1; i < 6; i++) g.add(at(box(0.04, 0.9, 0.04, red), xs - pw, top + 0.45, -pd / 2 + (i * pd) / 6));
            // diagonal struts from the stack up to the outer edge of the platform
            const sLen = Math.hypot(pw, 1.2);
            for (const z of [-pd / 2 + 0.08, pd / 2 - 0.08]) {
                const s = box(0.06, sLen, 0.06, red);
                s.rotation.z = Math.atan2(pw, 1.2);
                g.add(at(s, xs - pw / 2, top - 0.6, z));
            }
        }
    }

    // ------------------------------------------------- induced draught fan
    const fanImpellers: THREE.Object3D[] = [];
    const fanDepth = L.idFan.r * 0.9;
    /** left face of the fan's scroll outlet, where the chimney duct starts */
    const outFace = L.idFan.x - L.idFan.r - 0.3;

    function centrifugalFan(parent: THREE.Group, x: number, y: number, r: number, depth: number) {
        const green = std(C.green, { metalness: 0.2, roughness: 0.45 });
        const greenD = std(C.greenDark, { metalness: 0.2, roughness: 0.5 });
        parent.add(at(cylZ(r, depth, green, 40), x, y));
        // scroll outlet: leaves the housing to the left, low down, square to the chimney duct
        const ox1 = x - r * 0.25;
        parent.add(at(box(ox1 - outFace, SD.hFan, depth * 0.9, green), (outFace + ox1) / 2, SD.yLo + SD.hFan / 2));
        parent.add(at(box(0.08, SD.hFan + 0.16, depth * 0.9 + 0.16, greenD), outFace + 0.04, SD.yLo + SD.hFan / 2));
        // inlet ring + eye
        const ring = mesh(new THREE.TorusGeometry(r * 0.68, r * 0.07, 10, 40), greenD);
        parent.add(at(ring, x, y, depth / 2 + 0.02));
        const eye = mesh(new THREE.CircleGeometry(r * 0.66, 40), std('#1b2b14', { roughness: 0.9 }));
        parent.add(at(eye, x, y, depth / 2 + 0.015));
        // impeller (rotates)
        const imp = new THREE.Group();
        const bladeMat = std('#9bdc6a', { metalness: 0.3 });
        for (let i = 0; i < 5; i++) {
            const blade = box(r * 0.5, r * 0.14, 0.05, bladeMat);
            blade.position.x = r * 0.3;
            const holder = new THREE.Group();
            holder.rotation.z = (i / 5) * Math.PI * 2;
            blade.rotation.z = 0.5;
            holder.add(blade);
            imp.add(holder);
        }
        imp.add(cylZ(r * 0.12, 0.12, greenD));
        parent.add(at(imp, x, y, depth / 2 + 0.06));
        fanImpellers.push(imp);
        // collar on top where the duct from the collector comes down
        parent.add(at(cylY(L.fanDuct.r * 1.12, 0.22, greenD, 28), x, y + r - 0.12));
        // pedestal under the housing
        const pTop = y - r * 0.6;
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

    function motor(parent: THREE.Group, x: number, y: number, len = 1.0, r = 0.32) {
        const green = std(C.green, { metalness: 0.25, roughness: 0.45 });
        parent.add(at(cylX(r, len, green), x, y));
        for (let i = 0; i < 6; i++) parent.add(at(cylX(r * 1.06, 0.04, std(C.greenDark)), x - len / 2 + 0.15 + i * (len - 0.3) / 5, y));
        parent.add(at(box(len * 1.1, 0.14, r * 2.2, std(C.steelDark)), x, y - r - 0.07));
        parent.add(at(cylZ(r * 0.55, 0.1, std(C.greenDark)), x, y, r + 0.05));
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
        const fanTop = L.idFan.y + L.idFan.r;
        const fd = L.fanDuct;
        // collector outlet (left side, near the top) -> across and down into the ID fan
        g.add(pipe([
            [colLeft + 0.15, fd.y, 0],
            [L.idFan.x, fd.y, 0],
            [L.idFan.x, fanTop - 0.1, 0]
        ], fd.r, ductMat, 1.1));
        g.add(at(cylX(fd.r * 1.15, 0.12, dark), colLeft - 0.06, fd.y));
        g.add(at(cylY(fd.r * 1.06, 0.1, dark, 28), L.idFan.x, fanTop + 0.7));
        // ID fan outlet -> chimney: a straight piece with a damper, then a transition widening to the stack
        const xs = outFace - SD.straight;
        const xc = L.chimney.x + L.chimney.r * 0.6;
        const dFan = fanDepth * 0.9;
        const dStack = Math.min(L.chimney.r * 1.5, dFan * 1.4);
        g.add(at(box(SD.straight, SD.hFan, dFan, ductMat), outFace - SD.straight / 2, yFanOut));
        g.add(loft([xs, yFanOut, SD.hFan, dFan], [xc, yStackIn, SD.hStack, dStack], ductMat));
        for (const x of [outFace - 0.04, xs]) g.add(at(box(0.07, SD.hFan + 0.14, dFan + 0.14, dark), x, yFanOut));
        g.add(at(box(0.08, SD.hStack + 0.16, dStack + 0.16, dark), L.chimney.x + L.chimney.r * 0.92, yStackIn));
        g.add(at(cylZ(0.08, dFan + 0.3, dark), outFace - SD.straight / 2, yFanOut));
        g.add(at(cylZ(0.13, 0.06, dark), outFace - SD.straight / 2, yFanOut, dFan / 2 + 0.15));
        // boiler outlet -> collector inlet on its right side
        g.add(pipe([
            [B.x0 + 0.1, col.inletY, 0],
            [colRight - 0.15, col.inletY, 0]
        ], 0.42, ductMat));
    }

    // ------------------------------------------------------ dust collector
    /** bottom of the collector's rotary valve, where the dust drops out */
    const coneOut = new THREE.Vector3();
    /** multicyclone tubes of the box collector (for the flows) */
    const boxTubes: Pt[] = [];
    /** chutes from the collector outlet to each air lock */
    const lockPaths: Pt[][] = [];
    {
        const g = unit('dust_collector', 'dust_collector');
        const grey = std('#b7bdc4', { metalness: 0.55, roughness: 0.4 });
        const dark = std(C.steelDark);
        const tube = std('#e9edf1', { metalness: 0.5 });
        const frame = std(C.frame, { metalness: 0.2, roughness: 0.6 });
        const struct = unit('collector_frame', null);
        let ox = col.x;
        if (col.kind === 'cyclone') {
            const bodyH = col.yTop - col.yBody;
            g.add(at(cylY(col.r, bodyH, grey, 36), col.x, col.yBody));
            g.add(at(cylY(col.r * 1.04, 0.14, dark), col.x, col.yTop - 0.07));
            // hood on top of the body, chamfered on the left like the drawing
            const hw = col.r * 2 + 0.2;
            const hh = col.hoodTop - col.yTop;
            g.add(at(prism([[-hw / 2, 0], [hw / 2, 0], [hw / 2, hh], [-hw / 2 + 0.55, hh], [-hw / 2, hh - 0.45]], col.r * 2 + 0.1, grey), col.x, col.yTop));
            // long cone, its outlet pulled over to the left
            const coneH = col.yBody - col.yCone;
            const cg = new THREE.CylinderGeometry(col.r, 0.2, coneH, 36, 4);
            const p = cg.attributes.position as THREE.BufferAttribute;
            for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + col.coneShift * (0.5 - p.getY(i) / coneH));
            cg.computeVertexNormals();
            g.add(at(mesh(cg, grey), col.x, col.yCone + coneH / 2));
            ox = col.x + col.coneShift;
            // the row of cyclone tubes in the top of the body
            const ty = col.yTop - 0.45 - 0.75;
            for (const [dx, dz] of [[-0.6, 0], [-0.3, 0], [0, 0], [0.3, 0], [0.6, 0], [-0.45, 0.5], [-0.15, 0.5], [0.15, 0.5], [0.45, 0.5], [-0.45, -0.5], [-0.15, -0.5], [0.15, -0.5], [0.45, -0.5]]) {
                const x = col.x + dx * col.r;
                const z = dz * col.r;
                g.add(at(cylY(0.14, 0.75, tube, 16), x, ty, z));
                g.add(at(mesh(new THREE.CylinderGeometry(0.14, 0.05, 0.4, 16), tube), x, ty - 0.2, z));
            }
            label('Dust Collector', 'dust_collector', col.x, col.hoodTop + 0.5, 0, { primary: true });

            // frame: the right-hand columns stand against the boiler casing
            const half = Math.max(col.r + 0.1, B.x0 - 0.12 - col.x);
            const fd = col.r * 2 + 0.3;
            const yLow = col.yCone + (col.yBody - col.yCone) * 0.2;
            for (const dx of [-half, half]) {
                for (const dz of [-fd / 2, fd / 2]) struct.add(at(box(0.18, col.yTop, 0.18, frame), col.x + dx, col.yTop / 2, dz));
                for (const y of [col.yTop, col.yBody]) struct.add(at(box(0.14, 0.14, fd, frame), col.x + dx, y));
            }
            for (const dz of [-fd / 2, fd / 2]) {
                for (const y of [col.yTop, col.yBody, yLow]) struct.add(at(box(half * 2, 0.14, 0.14, frame), col.x, y, dz));
                // X bracing seen from the front
                const h = col.yBody - yLow;
                const diag = Math.hypot(half * 2, h);
                for (const s of [1, -1]) {
                    const br = box(0.08, diag, 0.08, frame);
                    br.rotation.z = s * Math.atan2(half * 2, h);
                    struct.add(at(br, col.x, (col.yBody + yLow) / 2, dz));
                }
            }
        } else {
            const bodyH = col.yTop - col.yBody;
            g.add(at(box(col.w, bodyH, col.d, grey), col.x, col.yBody + bodyH / 2));
            // sloping roof hood
            const hh = col.hoodTop - col.yTop;
            g.add(at(prism([[-col.w / 2, 0], [col.w / 2, 0], [col.w / 2, hh], [-col.w / 2 + col.w * 0.35, hh]], col.d, grey), col.x, col.yTop));
            // multicyclone tubes in the lower chamber
            const lowTop = Math.min(...col.beams);
            const ty = (lowTop + col.yBody) / 2 - 0.15;
            for (let i = 0; i < 6; i++) {
                for (const tz of [-col.d * 0.22, col.d * 0.22]) {
                    const tx = col.x - col.w / 2 + 0.3 + (i * (col.w - 0.6)) / 5;
                    g.add(at(cylY(0.16, 0.7, tube, 16), tx, ty, tz));
                    g.add(at(mesh(new THREE.CylinderGeometry(0.16, 0.05, 0.4, 16), tube), tx, ty - 0.2, tz));
                    boxTubes.push([tx, ty, tz]);
                }
            }
            // one hopper under the body, with an inspection door on its face
            const hh2 = col.yBody - col.yCone;
            g.add(at(funnel(col.w, 0.42, hh2, col.d, col.d * 0.45, grey), col.x, col.yBody));
            const f = 0.45;
            g.add(at(box(0.45, 0.35, 0.05, dark), col.x, col.yBody - hh2 * f, (col.d / 2) * (1 - f) + (col.d * 0.225) * f + 0.03));
            label('Dust Collector', 'dust_collector', col.x, col.hoodTop + 0.5, 0, { primary: true });

            const fx = col.w / 2 + 0.06;
            const fz = col.d / 2 + 0.06;
            for (const dx of [-fx, fx]) {
                for (const dz of [-fz, fz]) struct.add(at(box(0.18, col.yTop, 0.18, frame), col.x + dx, col.yTop / 2, dz));
                for (const y of [col.yTop, ...col.beams, col.yBody]) struct.add(at(box(0.14, 0.14, fz * 2, frame), col.x + dx, y));
            }
            for (const dz of [-fz, fz]) {
                for (const y of [col.yTop, ...col.beams, col.yBody]) struct.add(at(box(fx * 2, 0.16, 0.16, frame), col.x, y, dz));
            }
        }
        // outlet: stub, green rotary valve, stub
        const green = std(C.green);
        const greenD = std(C.greenDark);
        g.add(at(cylY(0.16, 0.3, grey, 16), ox, col.yCone - 0.3));
        g.add(at(cylZ(0.24, 0.42, green, 24), ox, col.yCone - 0.5));
        for (const y of [col.yCone - 0.25, col.yCone - 0.75]) g.add(at(box(0.44, 0.08, 0.44, greenD), ox, y));
        coneOut.set(ox, col.yCone - 0.8, 0);
        // chutes from the valve to the air locks (stacked locks are joined one under the other)
        L.airLocks.forEach((a, i) => {
            const top = a.y + 0.34;
            const prev = L.airLocks[i - 1];
            let pts: Pt[];
            if (prev && Math.abs(prev.x - a.x) < 0.3) pts = [[a.x, prev.y - 0.34, 0], [a.x, top, 0]];
            else if (Math.abs(a.x - coneOut.x) < 0.3) pts = [[coneOut.x, coneOut.y, 0], [a.x, top, 0]];
            else {
                const mid = (coneOut.y + top) / 2;
                pts = [[coneOut.x, coneOut.y, 0], [coneOut.x, mid, 0], [a.x, mid, 0], [a.x, top, 0]];
            }
            lockPaths.push(pts);
            g.add(pipe(pts, 0.12, grey, 0.25));
        });
    }

    // ------------------------------------------------------------ air locks
    L.airLocks.forEach((a, i) => {
        const g = unit(`air_lock_${i + 1}`, 'dust_collector');
        g.add(at(cylZ(0.26, 0.42, std(C.green)), a.x, a.y));
        g.add(at(box(0.44, 0.1, 0.44, std(C.greenDark)), a.x, a.y + 0.29));
        g.add(at(box(0.44, 0.1, 0.44, std(C.greenDark)), a.x, a.y - 0.29));
    });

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
    {
        const g = unit('casing', null);
        const casing = std(C.casing, { roughness: 0.7, metalness: 0.1 });
        const Hb = B.y1 - B.yBank;
        const Hf = B.y1 - B.yFurn;
        const convW = B.xMid - B.x0;
        const furnW = B.x1 - B.xMid;
        // back walls: the bank stops at its hoppers, the furnace goes down to the grate
        g.add(at(box(convW, Hb, 0.15, casing), B.x0 + convW / 2, B.yBank + Hb / 2, -zF));
        brick.repeat.set(furnW / 2.5, Hf / 2.5);
        g.add(at(box(furnW, Hf, 0.15, brickMat), B.xMid + furnW / 2, B.yFurn + Hf / 2, -zF));
        // left wall
        g.add(at(box(0.15, Hb, D, casing), B.x0, B.yBank + Hb / 2));
        // roof
        g.add(at(box(B.x1 - B.x0 + 0.3, 0.2, D + 0.2, std(C.steel, { metalness: 0.4 })), (B.x0 + B.x1) / 2, B.y1 + 0.1));
        // baffle between bank and furnace (refractory, short of the roof so the gas turns over it)
        const bBot = isFixed ? B.yFurn : Math.min(B.yBank, grateY(B.xMid) + 0.1);
        const bTop = B.yBank + Hb * 0.72;
        g.add(at(box(0.25, bTop - bBot, D, brickMat), B.xMid, (bTop + bBot) / 2));
        // glass fronts (cut-away) with an edge frame so the volumes still read
        for (const [x0, x1, y0] of [[B.x0, B.xMid, B.yBank], [B.xMid, B.x1, B.yFurn]] as const) {
            const h = B.y1 - y0;
            const front = box(x1 - x0, h, 0.02, frontGlass);
            front.castShadow = false;
            front.userData.op = 0.05;
            g.add(at(front, (x0 + x1) / 2, y0 + h / 2, zF));
            const edges = new THREE.LineSegments(
                new THREE.EdgesGeometry(new THREE.BoxGeometry(x1 - x0, h, D)),
                new THREE.LineBasicMaterial({ color: '#f2b25c', transparent: true, opacity: 0.55 })
            );
            g.add(at(edges, (x0 + x1) / 2, y0 + h / 2));
        }
        // buckstays on top (the little posts in the drawing)
        for (let i = 0; i < 5; i++) {
            const x = B.xMid + 0.3 + (i * (furnW - 0.6)) / 4;
            g.add(at(box(0.12, 0.35, 0.12, std(C.frame)), x, B.y1 + 0.35, zF - 0.2));
        }
        // support columns under the bank (between and beside its hoppers)
        const legMat = std(C.frame);
        const legXs = [B.x0 + 0.15];
        if (L.hoppers.length >= 2) legXs.push((L.hoppers[0].x + L.hoppers[1].x) / 2);
        if (bBot > 0.3 && B.xMid - 0.15 < gr.x0 - 0.2) legXs.push(B.xMid - 0.15);
        for (const x of legXs) for (const z of [-zF + 0.2, zF - 0.2]) g.add(at(box(0.3, B.yBank, 0.3, legMat), x, B.yBank / 2, z));
    }
    if (L.sunkenPit) {
        // fixed grates: the furnace and its under-grate chamber stand on a foundation; the ash pit is sunk into it
        const g = unit('foundation', null, false);
        const conc = std('#a3a7ac', { roughness: 0.95, metalness: 0.05 });
        const x0 = B.xMid - 0.15;
        const x1 = B.x1 + 0.25;
        g.add(at(box(x1 - x0, B.yFurn, D + 0.3, conc), (x0 + x1) / 2, B.yFurn / 2));
    }

    // furnace front wall (fuel side) = "Boiler Front" section
    {
        const g = unit('boiler_front', 'boiler_front');
        const H = B.y1 - B.yFurn;
        g.add(at(box(0.3, H, D, brickMat), B.x1, B.yFurn + H / 2));
        // fire door
        const doorY = gyTop + 1.3;
        g.add(at(box(0.12, 0.9, 1.1, std('#4a4f57', { metalness: 0.6 })), B.x1 + 0.2, doorY, 1.2));
        g.add(at(cylX(0.05, 0.25, std('#d0d4d9')), B.x1 + 0.32, doorY, 1.55));
        // pneumatic cylinder for the door
        g.add(at(cylY(0.12, 1.1, std('#d9dde2', { metalness: 0.6 })), B.x1 + 0.32, doorY + 0.5, 0.45));
        // pressure gauge
        const gauge = cylX(0.22, 0.08, std('#f2f2f2', { metalness: 0.1, roughness: 0.3 }));
        g.add(at(gauge, B.x1 + 0.2, doorY + 2.0, -0.8));
        label('Boiler Front Section', 'boiler_front', B.x1 + 0.2, B.y1 - 1.6, zF - 0.3, { primary: true });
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
        g.add(at(box(0.12, 1.1, 0.1, std('#7ec8ff', { emissive: '#1b5d99', emissiveIntensity: 0.6 })), sd.x + sd.r * 0.7, sd.y - 0.2, D / 2 + 0.45));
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
        if (so.kind === 'arrow') {
            // up from the top of the drum, along to the stop valve, then the outlet arrow
            steamPath = [[sd.x, sd.y + sd.r - 0.1, 0], [sd.x, yUp, 0], [xEnd, yUp, 0]];
            g.add(pipe(steamPath, 0.15, red, 0.35));
            valve(sd.x + so.run * 0.6, yUp);
            const arrow = mesh(new THREE.ConeGeometry(0.28, 0.6, 20), red);
            arrow.rotation.z = -Math.PI / 2;
            g.add(at(arrow, xEnd + 0.3, yUp));
            steamTip.set(xEnd + 0.6, yUp, 0);
        } else {
            // an inverted U from the drum down onto the steam main, which runs along above the roof
            steamPath = [[sd.x, sd.y + sd.r - 0.1, 0], [sd.x, yUp, 0], [xEnd, yUp, 0], [xEnd, so.headerY, 0], [so.headerEnd, so.headerY, 0]];
            g.add(pipe(steamPath.slice(0, 4), 0.14, red, 0.3));
            const hx0 = xEnd - 0.2;
            g.add(at(cylX(0.17, so.headerEnd - hx0, red), (hx0 + so.headerEnd) / 2, so.headerY));
            valve(xEnd + 0.5, so.headerY);
            valve(so.headerEnd - 0.4, so.headerY);
            g.add(at(cylX(0.25, 0.06, dark), so.headerEnd, so.headerY));
            for (const x of [hx0 + 0.15, so.headerEnd - 0.15]) g.add(at(cylY(0.04, so.headerY - B.y1 - 0.15, dark, 8), x, B.y1 + 0.2));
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
        g.add(at(cylY(0.07, 0.6, std(C.steelDark)), wd.x, wd.y - wd.r - 0.55, 1.5));
        g.add(at(box(0.3, 0.22, 0.22, std('#c23a2f')), wd.x, wd.y - wd.r - 0.6, 1.5));
        label('Water Drum', 'water_drum', wd.x, wd.y + wd.r + 0.25, zF, { primary: true });
    }

    // -------------------------------------------------- tubes (visual only)
    // Generating bank: nested loops from the underside of the steam drum, fanning out and running
    // down to the water drum - cold downcomers on the left, hot risers on the right (front view).
    const loopN = 6;
    const loopZ = [-1.65, -0.55, 0.55, 1.65];
    function bankLoop(side: 1 | -1, i: number, z: number): Pt[] {
        const f = (i + 1) / loopN; // 1 = the outermost tube
        const room = side < 0 ? sd.x - (B.x0 + 0.35) : B.xMid - 0.4 - sd.x;
        const w = 0.18 + (room - 0.18) * f;
        const a = 0.3 + 1.15 * f; // how far round each drum the tube is tied in
        const yA = sd.y - sd.r - 0.35 - 0.55 * f;
        const yB = wd.y + wd.r + 0.35 + 0.55 * f;
        return [
            [sd.x + side * Math.sin(a) * sd.r * 0.96, sd.y - Math.cos(a) * sd.r * 0.96, z],
            [sd.x + side * w * 0.8, yA, z],
            [sd.x + side * w, yA - 0.35, z],
            [wd.x + side * w, yB + 0.35, z],
            [wd.x + side * w * 0.8, yB, z],
            [wd.x + side * Math.sin(a) * wd.r * 0.96, wd.y + Math.cos(a) * wd.r * 0.96, z]
        ];
    }
    // furnace water walls: rows of vertical tubes across the furnace, front and back (seen face on from the front)
    const wallZ = [-(zF - 0.35), zF - 0.35];
    const hdrTop = B.y1 - 0.45;
    const wx0 = B.xMid + 0.4;
    const wx1 = B.x1 - 0.45;
    const hdrBot = (x: number) => Math.max(grateY(x), B.yFurn) + 0.45;
    const feedPaths: Pt[][] = [];
    {
        const g = unit('tubes', null);
        const red = std(C.red, { metalness: 0.3, roughness: 0.45 });
        const blue = std(C.blue, { metalness: 0.3, roughness: 0.45 });
        for (const z of loopZ) {
            for (let i = 0; i < loopN; i++) {
                g.add(smoothTube(bankLoop(-1, i, z), 0.05, blue, 8));
                g.add(smoothTube(bankLoop(1, i, z), 0.05, red, 8));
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
                m4.compose(new THREE.Vector3(x, (y0 + hdrTop) / 2, z), q, new THREE.Vector3(1, hdrTop - y0, 1));
                wall.setMatrixAt(k++, m4);
            }
        }
        wall.castShadow = true;
        g.add(wall);
        for (const z of wallZ) {
            // top header, and the risers along under the roof back to the steam drum
            g.add(at(cylX(0.11, wx1 - wx0 + 0.3, red), (wx0 + wx1) / 2, hdrTop, z));
            for (const dz of [-0.18, 0.18]) {
                g.add(smoothTube([
                    [wx0 - 0.1, hdrTop, z + dz],
                    [B.xMid - 0.1, B.y1 - 0.3, z * 0.9 + dz],
                    [sd.x + sd.r + 0.5, sd.y - 0.15, z * 0.7 + dz],
                    [sd.x + sd.r * 0.85, sd.y - 0.1, z * 0.55 + dz]
                ], 0.06, red));
            }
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
        L.hoppers.forEach((h) => {
            g.add(at(funnel(h.w, 0.32, h.h, D * 0.8, D * 0.5, mat), h.x, h.yTop));
            const yb = h.yTop - h.h;
            g.add(at(cylY(0.13, 0.3, std(C.steelDark), 12), h.x, yb - 0.3));
            g.add(at(cylZ(0.2, 0.36, std(C.green), 20), h.x, yb - 0.48));
            g.add(at(box(0.38, 0.07, 0.38, std(C.greenDark)), h.x, yb - 0.27));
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
                for (let i = 0; i < n2; i++) holder.add(at(cylZ(0.085, width + 0.5, blue, 16), -len / 2 + (i + 0.5) * (len / n2), -0.17));
                for (const z of [-(width / 2 + 0.25), width / 2 + 0.25]) holder.add(at(cylX(0.13, len + 0.2, blue), 0, -0.17, z));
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
            // hydraulic power pack under the bank, its ram pushing into the grate
            if (L.hydraulic) {
                const hp = L.hydraulic;
                g.add(at(cylX(0.48, 1.15, std(C.green)), hp.x, hp.y));
                g.add(at(box(1.35, 0.14, 1.2, std(C.frame)), hp.x, hp.y - 0.55));
                for (const dx of [-0.55, 0.55]) g.add(at(box(0.1, hp.y - 0.55, 0.1, std(C.frame)), hp.x + dx, (hp.y - 0.55) / 2, 0.5));
                const rodEnd = gr.x0 + 0.3;
                g.add(at(cylX(0.06, rodEnd - (hp.x + 0.55), std('#d9dde2', { metalness: 0.6 })), (rodEnd + hp.x + 0.55) / 2, hp.y));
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
            grateAnim.push({ obj: deck, base: deck.position.clone(), dir: new THREE.Vector3(1, 0.4, 0).normalize(), phase: 0, amp: 0.03, freq: 7 });
            for (let i = 0; i < 6; i++) {
                const spring = box(0.06, 0.6, width * 0.9, std(C.steelDark));
                spring.rotation.z = -0.35;
                holder.add(at(spring, -len / 2 + 0.4 + (i * (len - 0.8)) / 5, -0.38));
            }
        }
        label('Grate Section', 'grate', (gr.x0 + gr.x1) / 2, gyTop + 0.35, zF - 0.2, { primary: true });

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
        if (L.vgMotor) motor(g, L.vgMotor.x, L.vgMotor.y, 0.8, 0.28);
    }

    // --------------------------- equipment under the fuel supply, outside the front wall
    const endPipes: Pt[][] = [];
    let ashOut: Pt | null = null;
    if (L.grateEnd) {
        const g = unit('grate_end', 'grate_section');
        const blue = std(C.blue, { metalness: 0.35 });
        const dark = std(C.steelDark);
        const dep = D * 0.75;
        const xw = B.x1 + 0.15; // outside face of the front wall
        const pipeZ = [-0.7, -1.2, -1.7];
        if (L.grateEnd === 'housing') {
            // reciprocating: grate-end housing with its cooling-water pipes, manifold, tank and drive motor
            const orange = std(C.casing, { roughness: 0.6 });
            const yb = gyLow - 0.7;
            const xa = B.x1 - 0.2;
            const xb = B.x1 + 1.1;
            const topAt = (x: number) => gyLow + 1.3 - ((x - xa) * 0.5) / (xb - xa);
            g.add(prism([[xa, yb], [xb, yb], [xb, topAt(xb)], [xa, topAt(xa)]], dep, orange));
            g.add(at(cylX(0.08, 0.5, std('#b9b08a')), xb + 0.25, gyLow + 0.05, 0.4));
            g.add(at(cylY(0.22, 1.1, orange, 24), xb + 0.2, yb + 0.12, 0.9));
            for (const y of [yb + 0.12, yb + 1.22]) g.add(at(cylY(0.25, 0.05, dark, 24), xb + 0.2, y, 0.9));
            endMotor(g, B.x1 + 0.62, 0.32, 0.25, 0.6, dep / 2 - 0.1);
            g.add(at(box(2.2, 0.1, dep, dark), B.x1 + 0.8, 0.05));
            for (const x of [xa + 0.15, xb - 0.15]) g.add(at(box(0.12, yb - 0.1, 0.12, std(C.frame)), x, (yb + 0.1) / 2, dep / 2 - 0.2));
            const yM = gyLow + 1.55;
            pipeZ.forEach((z, i) => {
                const mx = B.x1 + 0.3 + i * 0.25;
                const y0 = gyLow + 2.6 - i * 0.37;
                const xr = B.x1 + 1.75 - i * 0.12;
                const pts: Pt[] = [[xw, y0, z], [xr, y0 - 0.3, z], [xr, yM, z], [mx, yM, z]];
                endPipes.push(pts);
                g.add(pipe(pts, 0.08, blue, 0.22));
                const ys = topAt(mx);
                g.add(at(cylY(0.1, yM - ys + 0.05, std('#efe6c4'), 12), mx, ys - 0.05, z));
            });
            ashOut = [B.x1 + 0.5, yb + 0.15, 0];
        } else {
            // vibrating: ash chute below a sloping pre-grate plate, into the submerged ash conveyor
            const red = std(C.chute, { roughness: 0.6 });
            const green = std(C.green, { roughness: 0.6 });
            const p0y = gyLow + 1.45;
            const p1y = gyLow + 0.95;
            const xr = B.x1 + 1.25;
            const plateL = Math.hypot(xr + 0.35 - (B.x1 - 0.1), p0y - p1y);
            const plate = box(plateL, 0.14, dep, std(C.iron, { metalness: 0.5 }));
            plate.rotation.z = Math.atan2(p1y - p0y, xr + 0.35 - (B.x1 - 0.1));
            g.add(at(plate, (B.x1 - 0.1 + xr + 0.35) / 2, (p0y + p1y) / 2));
            g.add(prism([[B.x1 - 0.05, 1.1], [B.x1 + 0.35, 0.75], [B.x1 + 1.1, 0.75], [xr, 1.1], [xr, p1y - 0.1], [B.x1 - 0.05, p0y - 0.1]], dep * 0.85, red));
            const col2 = box(0.4, p1y - 0.5, dep, brickMat);
            g.add(at(col2, xr + 0.2, 0.4 + (p1y - 0.5) / 2));
            g.add(at(box(0.75, 0.75, dep * 0.8, green), B.x1 + 0.72, 0.375));
            for (const y of [0.2, 0.55]) g.add(at(box(0.8, 0.06, dep * 0.82, std(C.greenDark)), B.x1 + 0.72, y));
            g.add(at(box(2.4, 0.1, dep, dark), B.x1 + 0.9, 0.05));
            // cooling-water pipes from the front wall down to a header at the end of the plate
            const hx = xr + 0.55;
            const hy = p1y - 0.15;
            g.add(at(cylZ(0.13, dep, blue), hx, hy));
            pipeZ.forEach((z, i) => {
                const y0 = gyLow + 2.65 - i * 0.25;
                const pts: Pt[] = [[xw, y0, z], [hx, y0 - 0.35, z], [hx, hy + 0.12, z]];
                endPipes.push(pts);
                g.add(pipe(pts, 0.08, blue, 0.25));
            });
            const under: Pt[] = [[B.x1 + 0.05, p0y - 0.18, 0.8], [hx - 0.1, hy, 0.8]];
            endPipes.push(under);
            g.add(pipe(under, 0.07, blue));
            ashOut = [B.x1 + 0.72, 0.3, 0];
        }
    }

    // ------------------------------------------------------- fuel supply
    {
        const g = unit('fuel_supply', 'boiler_front');
        const f = L.fuel;
        const chute = std(C.chute, { roughness: 0.6, metalness: 0.25 });
        g.add(pipe([
            [f.x, f.yTop, 0],
            [f.x, f.yBend, 0],
            [B.x1 + 0.1, f.yIn, 0]
        ], 0.42, chute, 0.8));
        // rotary feeder on top
        g.add(at(box(1.0, 0.8, 1.0, std(C.green)), f.x, f.yTop + 0.4));
        g.add(at(cylZ(0.28, 1.05, std(C.greenDark)), f.x, f.yTop + 0.4));
        // red arrow pointing down
        const arr = mesh(new THREE.ConeGeometry(0.3, 0.55, 18), std('#e23b2e', { emissive: '#a01a10', emissiveIntensity: 0.4 }));
        arr.rotation.z = Math.PI;
        g.add(at(arr, f.x, f.yTop + 1.3));
        g.add(at(cylY(0.08, 0.5, std('#e23b2e')), f.x, f.yTop + 1.45));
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
        const fanTop = L.idFan.y + L.idFan.r;
        const fd = L.fanDuct;
        const colIn = col.inletY;
        const inEnd = colRight - (col.kind === 'cyclone' ? 0.25 : 0.2);

        // hot flue gas: furnace -> over the baffle -> down the bank -> out to the collector
        for (const z of [-1.6, -0.6, 0.4, 1.4]) {
            stream('flue', [
                [fx, gyTop + 0.6, z],
                [fx, B.y1 - 1.0, z],
                [B.xMid - 0.3, B.y1 - 1.1, z],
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
            [L.chimney.x, yStackIn, 0],
            [L.chimney.x, 0.35 + L.chimney.h, 0]
        ], 40, 0.04, 0.28, 0.8, 0.08, '#d8b48a');

        // fuel down the chute and onto the grate
        const f = L.fuel;
        const xa = gr.x1 - 0.4;
        const xb = Math.max(gr.x0, B.xMid) + 0.5;
        for (const z of [-0.25, 0.25]) {
            stream('fuel', [
                [f.x, f.yTop + 0.3, z],
                [f.x, f.yBend, z],
                [B.x1, f.yIn, z],
                [xa, grateY(xa) + 0.18, z * 4],
                [xb, grateY(xb) + 0.2, z * 6]
            ], 16, 0.06, 0.24, 0.7, 0.16);
        }

        // combustion air: drawn in under the grate and up through the fuel bed
        const nAir = 7;
        const ax0 = Math.max(gr.x0, B.xMid) + 0.4;
        for (let i = 0; i < nAir; i++) {
            const x = ax0 + (i * (gr.x1 - 0.4 - ax0)) / (nAir - 1);
            const y = grateY(x);
            for (const z of [-1.2, 0.0, 1.2]) {
                stream('air', [[x + 0.3, Math.max(B.yFurn + 0.15, y - 1.6), z + 0.3], [x, y - 0.1, z], [x - 0.15, y + 0.9, z * 0.8]], 3, 0.32, 0.18, 0.3, 0.06);
            }
        }

        // generating bank: cold water down the outer downcomer loops, steam/water mix up the riser loops
        for (const z of loopZ) {
            for (const i of [loopN - 1, loopN - 3]) {
                curveStream('water', bankLoop(-1, i, z), 9, 0.12, 0.2);
                curveStream('water', [...bankLoop(1, i, z)].reverse(), 8, 0.12, 0.16, '#cdeeff');
            }
        }
        // furnace water walls: up the tubes, along the top header and back to the steam drum
        for (const z of wallZ) {
            for (const fr of [0.15, 0.5, 0.85]) {
                const x = wx0 + (wx1 - wx0) * fr;
                stream('steam', [
                    [x, hdrBot(x), z],
                    [x, hdrTop, z],
                    [wx0 - 0.1, hdrTop, z],
                    [B.xMid - 0.1, B.y1 - 0.3, z * 0.9],
                    [sd.x + sd.r + 0.5, sd.y - 0.15, z * 0.7],
                    [sd.x + sd.r * 0.85, sd.y - 0.1, z * 0.55]
                ], 12, 0.1, 0.2, 0.4, 0);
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
        // down to the outlet valve and out through the air locks
        const exits: Pt[][] = [];
        {
            const start: Pt = [coneOut.x, coneOut.y + 0.8, 0];
            const add = (list: Pt[], p: Pt) => {
                const last = list[list.length - 1];
                if (!last || Math.hypot(last[0] - p[0], last[1] - p[1], last[2] - p[2]) > 1e-3) list.push(p);
            };
            let cur: Pt[] = [start];
            L.airLocks.forEach((a, i) => {
                const prev = L.airLocks[i - 1];
                if (prev && Math.abs(prev.x - a.x) >= 0.3) {
                    exits.push([...cur, [prev.x, 0.1, 0]]);
                    cur = [start];
                }
                for (const p of lockPaths[i]) add(cur, p);
                add(cur, [a.x, a.y - 0.34, 0]);
            });
            const last = L.airLocks[L.airLocks.length - 1];
            exits.push([...cur, [last.x, 0.1, 0]]);
        }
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
                pts.push([coneOut.x, col.yCone - 0.3, 0]);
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
                stream('water', [[x, grateY(x) - 0.17, w / 2 + 0.25], [x, grateY(x) - 0.17, -w / 2 - 0.25]], 8, 0.18, 0.16, 0.1, 0);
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
        for (const e of exits) stream('ash', e, 5, 0.2, 0.15, 0.2, 0.06);
    }
    const TAIL = 2;
    const flowCount = streams.reduce((a, s) => a + s.count, 0) * (TAIL + 1);
    const flows = new Particles(flowCount, dot, true);
    root.add(flows.points);

    // ------------------------------------------------- fire
    const len = gr.x1 - gr.x0;
    const bedY = (x: number) => grateY(x) + 0.12;
    const flameTop = Math.min(B.y1 - 1.5, gyTop + (B.y1 - B.yFurn) * 0.55);
    // the flames stay over the part of the grate inside the furnace
    const fx0 = Math.max(gr.x0, B.xMid + 0.15);
    const fLen = gr.x1 - fx0;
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
    fireLight.position.set((fx0 + gr.x1) / 2, gyTop + 1.4, 0.5);
    root.add(fireLight);
    const fireLight2 = new THREE.PointLight('#ff9a3a', 14, 7, 1.8);
    fireLight2.position.set(fx0 + fLen * 0.25, gyTop + 0.8, -0.8);
    root.add(fireLight2);

    // ------------------------------------------------- smoke & steam plumes
    const SMOKE = 130;
    const smoke = new Particles(SMOKE, cloud, false);
    root.add(smoke.points);
    const smokeState = Array.from({ length: SMOKE }, (_, i) => ({ life: i / SMOKE, seed: Math.random() * 10, spin: (Math.random() - 0.5) * 1.6 }));
    const stackTop = new THREE.Vector3(L.chimney.x, 0.35 + L.chimney.h + 0.1, 0);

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
            const top = 0.35 + L.chimney.h;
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