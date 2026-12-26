"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Compass, Navigation } from "lucide-react";
import type { ZoneUserAccount } from "./Factory2DBlueprintMap";

// ============================================================================
// SINGLE SOURCE OF TRUTH: Chuyển đổi tọa độ 1:1 từ Bản đồ 2D (1240×860) → 3D (m)
// 1 mét = 28 đơn vị SVG → Khu xưởng chữ L đúng quy mô 1.000 m²
// ============================================================================
const SCALE = 28;
const CX = 585;
const CZ = 427;
const toX = (svgX: number) => (svgX - CX) / SCALE;
const toZ = (svgY: number) => (svgY - CZ) / SCALE;
const toSvgX = (x: number) => x * SCALE + CX;
const toSvgY = (z: number) => z * SCALE + CZ;

export interface FactoryWaypoint {
  id: string;
  label: string;
  svgX: number;
  svgY: number;
  lookSvgX: number;
  lookSvgY: number;
  agentLabel: string;
}

// 9 điểm dịch chuyển 1:1 khớp đúng 2 cổng mặt tiền bên PHẢI & 9 khu trên bản đồ 2D
export const FACTORY_WAYPOINTS: FactoryWaypoint[] = [
  {
    id: "giao-hang-gia-cong",
    label: "1. Cổng Chính & Giao Nhận GC",
    svgX: 1110,
    svgY: 652,
    lookSvgX: 900,
    lookSvgY: 750,
    agentLabel: "QL: Hà",
  },
  {
    id: "khu-ui",
    label: "2. 4 Bàn Ủi & Khuy Nút",
    svgX: 900,
    svgY: 650,
    lookSvgX: 900,
    lookSvgY: 525,
    agentLabel: "QL: Minh",
  },
  {
    id: "soan-npl",
    label: "3. Cổng & Khu Soạn NPL",
    svgX: 1080,
    svgY: 378,
    lookSvgX: 650,
    lookSvgY: 378,
    agentLabel: "QL: Lan",
  },
  {
    id: "ban-hang-trung-bay",
    label: "4. Phòng Bán Hàng & Mẫu",
    svgX: 590,
    svgY: 652,
    lookSvgX: 590,
    lookSvgY: 760,
    agentLabel: "QL: Vy",
  },
  {
    id: "he-thong-ung-dung",
    label: "5. Ban Giám Đốc & ERP",
    svgX: 350,
    svgY: 652,
    lookSvgX: 330,
    lookSvgY: 760,
    agentLabel: "QL: Mavis",
  },
  {
    id: "dong-goi-tp",
    label: "6. Gấp Xếp Đóng Gói",
    svgX: 440,
    svgY: 646,
    lookSvgX: 440,
    lookSvgY: 540,
    agentLabel: "QL: Lan",
  },
  {
    id: "thiet-ke-so-do",
    label: "7. Phòng Sơ Đồ & Lệnh Cắt",
    svgX: 255,
    svgY: 650,
    lookSvgX: 110,
    lookSvgY: 600,
    agentLabel: "QL: MIMIN Help",
  },
  {
    id: "khau-cat",
    label: "8. Khu Cắt (2 Bàn + 4 Máy)",
    svgX: 300,
    svgY: 410,
    lookSvgX: 250,
    lookSvgY: 210,
    agentLabel: "QL: Minh",
  },
  {
    id: "kho-vai",
    label: "9. Khu Vực Kho Vải",
    svgX: 560,
    svgY: 205,
    lookSvgX: 690,
    lookSvgY: 165,
    agentLabel: "QL: Lan",
  },
];

interface WallBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  bg = "#ffffff",
  accent = "#0A4F3C",
  titleColor = "#0f172a"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 32);
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
  ctx.fillStyle = titleColor;
  ctx.font = "900 50px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, canvas.width / 2, 126);
  ctx.fillStyle = "#334155";
  ctx.font = "700 30px sans-serif";
  ctx.fillText(subtitle, canvas.width / 2, 192);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeBadgeSprite(text: string, bg = "#064e3b", border = "#facc15"): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(12, 16, 536, 96, 48);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 33px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 280, 66);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 0.54, 1);
  return sprite;
}

function createWorkerMesh(shirtColor: number, pantsColor: number, label: string): THREE.Group {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });

  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.78, 10), legMat);
  leftLeg.position.set(-0.11, 0.39, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.78, 10), legMat);
  rightLeg.position.set(0.11, 0.39, 0);
  rightLeg.castShadow = true;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.24), shirtMat);
  torso.position.set(0, 1.06, 0);
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), skinMat);
  head.position.set(0, 1.52, 0);
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.165, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.set(0, 1.54, 0);

  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.46, 8), shirtMat);
  leftArm.position.set(-0.27, 1.04, 0.11);
  leftArm.rotation.x = -Math.PI / 3;
  leftArm.name = "armL";
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.46, 8), shirtMat);
  rightArm.position.set(0.27, 1.04, 0.11);
  rightArm.rotation.x = -Math.PI / 3;
  rightArm.name = "armR";

  const badge = makeBadgeSprite(label, "rgba(2, 44, 34, 0.92)", "#34d399");
  badge.position.set(0, 2.05, 0);
  badge.scale.set(1.7, 0.4, 1);

  g.add(leftLeg, rightLeg, torso, head, hair, leftArm, rightArm, badge);
  return g;
}

export function FactoryWalkthrough3DGame({
  activeZoneId,
  staffByZone = {},
  onSelectZone,
  onBackToMap,
}: {
  activeZoneId: string;
  staffByZone?: Record<string, ZoneUserAccount[]>;
  onSelectZone: (zoneId: string) => void;
  onBackToMap?: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const minimapArrowRef = useRef<SVGGElement>(null);
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;
  const staffByZoneRef = useRef(staffByZone);
  staffByZoneRef.current = staffByZone;

  const keysRef = useRef<Record<string, boolean>>({});
  const targetPosRef = useRef<{ x: number; z: number; yaw: number } | null>(null);
  const cameraModeRef = useRef<"walk" | "flycam">("walk");
  const speedMultRef = useRef<number>(1);
  const autoTourRef = useRef<boolean>(false);
  const autoTourIdxRef = useRef<number>(0);
  const autoTourWaitRef = useRef<number>(0);

  // Xuất phát ngay CỔNG CHÍNH (cạnh PHẢI, svgX=1110, svgY=652) nhìn thẳng sang TRÁI vào hành lang chính
  const camStateRef = useRef({
    x: toX(1110),
    z: toZ(652),
    yaw: Math.PI / 2,
    pitch: -0.05,
    targetYaw: Math.PI / 2,
    targetPitch: -0.05,
    walkPhase: 0,
    flyAngle: 0.7,
    flyDist: 28,
  });

  const [cameraMode, setCameraMode] = useState<"walk" | "flycam">("walk");
  const [speedMode, setSpeedMode] = useState<"normal" | "fast">("normal");
  const [autoTour, setAutoTour] = useState<boolean>(false);
  const [nearestLabel, setNearestLabel] = useState<string>("Cổng chính (Cạnh phải) · Lối vào xưởng");
  const [pointerLocked, setPointerLocked] = useState(false);

  const switchCameraMode = (mode: "walk" | "flycam") => {
    cameraModeRef.current = mode;
    setCameraMode(mode);
    if (mode === "flycam") {
      autoTourRef.current = false;
      setAutoTour(false);
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
  };

  const toggleSpeed = () => {
    const next = speedMode === "normal" ? "fast" : "normal";
    speedMultRef.current = next === "fast" ? 1.9 : 1;
    setSpeedMode(next);
  };

  const toggleAutoTour = () => {
    const next = !autoTour;
    autoTourRef.current = next;
    setAutoTour(next);
    if (next) {
      switchCameraMode("walk");
      autoTourIdxRef.current = 0;
      autoTourWaitRef.current = 0;
      const wp = FACTORY_WAYPOINTS[0];
      const x = toX(wp.svgX);
      const z = toZ(wp.svgY);
      const yaw = Math.atan2(-(toX(wp.lookSvgX) - x), -(toZ(wp.lookSvgY) - z));
      targetPosRef.current = { x, z, yaw };
      onSelectZoneRef.current(wp.id);
      setNearestLabel(wp.label);
    }
  };

  const teleportTo = (wp: FactoryWaypoint) => {
    autoTourRef.current = false;
    setAutoTour(false);
    const x = toX(wp.svgX);
    const z = toZ(wp.svgY);
    const dx = toX(wp.lookSvgX) - x;
    const dz = toZ(wp.lookSvgY) - z;
    const yaw = Math.atan2(-dx, -dz);
    switchCameraMode("walk");
    targetPosRef.current = { x, z, yaw };
    onSelectZoneRef.current(wp.id);
    setNearestLabel(wp.label);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1f19);
    scene.fog = new THREE.Fog(0x0b1f19, 34, 78);

    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      140
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Ánh sáng xưởng tối ưu 60FPS mượt nhẹ
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x14532d, 1.15);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.0);
    sun.position.set(14, 24, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    scene.add(sun);

    const walls: WallBox[] = [];
    const clickableMeshes: Array<{ mesh: THREE.Object3D; zoneId: string }> = [];
    const animatedWorkers: THREE.Group[] = [];
    const beacons: THREE.Sprite[] = [];

    // VẬT LIỆU TỐI ƯU HIỆU NĂNG CAO (60FPS ỔN ĐỊNH KHÔNG LAG)
    const epoxyMat = new THREE.MeshStandardMaterial({
      color: 0x168d48,
      roughness: 0.28,
      metalness: 0.12,
    });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.82 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.34,
      roughness: 0.15,
      metalness: 0.1,
    });
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.35 });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const shelfBlueMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.4 });

    // Helper dựng hộp tường 3D từ tọa độ SVG + tự động đăng ký Wall Collision!
    const addWall = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      height = 5.4,
      thickness = 0.28,
      material: THREE.Material = wallMat,
      collide = true
    ) => {
      const ax = toX(x1);
      const az = toZ(y1);
      const bx = toX(x2);
      const bz = toZ(y2);
      const len = Math.hypot(bx - ax, bz - az);
      const cx = (ax + bx) / 2;
      const cz = (az + bz) / 2;
      const isHoriz = Math.abs(bx - ax) >= Math.abs(bz - az);
      const w = isHoriz ? len : thickness;
      const d = isHoriz ? thickness : len;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), material);
      mesh.position.set(cx, height / 2, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      if (collide) {
        walls.push({
          minX: cx - w / 2 - 0.35,
          maxX: cx + w / 2 + 0.35,
          minZ: cz - d / 2 - 0.35,
          maxZ: cz + d / 2 + 0.35,
        });
      }
      return mesh;
    };

    // Helper dựng sàn/bàn theo tọa độ SVG (x, y, w, h)
    const addSvgBox = (
      svgX: number,
      svgY: number,
      svgW: number,
      svgH: number,
      heightM: number,
      yCenterM: number,
      mat: THREE.Material,
      zoneId?: string
    ) => {
      const w = svgW / SCALE;
      const d = svgH / SCALE;
      const cx = toX(svgX + svgW / 2);
      const cz = toZ(svgY + svgH / 2);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, heightM, d), mat);
      mesh.position.set(cx, yCenterM, cz);
      mesh.castShadow = heightM > 0.05;
      mesh.receiveShadow = true;
      scene.add(mesh);
      if (zoneId) clickableMeshes.push({ mesh, zoneId });
      return mesh;
    };

    // 1. SÀN EPOXY XANH LÁ HÌNH CHỮ L ĐÚNG BẢN ĐỒ 2D (2 khối ghép khớp chữ L)
    // Khối trên-trái (Khu Cắt + Kho Vải): svg 18..818 x 18..310
    addSvgBox(18, 18, 800, 294, 0.12, -0.06, epoxyMat);
    // Khối dưới rộng toàn bộ: svg 18..1152 x 306..836
    addSvgBox(18, 306, 1134, 530, 0.12, -0.06, epoxyMat);

    // Vạch vàng lối đi chính chạy từ Cổng Chính (phải) sang trái (svgY=624 & 680)
    addSvgBox(230, 622, 916, 4, 0.02, 0.01, yellowMat);
    addSvgBox(230, 678, 916, 4, 0.02, 0.01, yellowMat);
    // Vạch vàng lối Lấy Hàng GC & NPL (svgY=352 & 414)
    addSvgBox(740, 350, 404, 4, 0.02, 0.01, yellowMat);
    addSvgBox(740, 412, 404, 4, 0.02, 0.01, yellowMat);

    // 2. BỨC TƯỜNG BAO QUANH HÌNH CHỮ L + 2 CỔNG MẶT TIỀN BÊN PHẢI + TƯỜNG NGĂN PHÒNG
    // Tường trên cùng (Khu Cắt + Kho Vải)
    addWall(18, 18, 818, 18);
    // Tường bậc chữ L phía trên Khu Soạn NPL
    addWall(818, 18, 818, 306);
    addWall(818, 306, 1152, 306);
    // Tường mặt tiền bên PHẢI có 2 CỔNG MỞ (Cổng NPL y=340..412 & Cổng Chính y=616..688)
    addWall(1152, 306, 1152, 340);
    addWall(1152, 412, 1152, 616);
    addWall(1152, 688, 1152, 836);
    // Tường dưới cùng & tường trái
    addWall(18, 836, 1152, 836);
    addWall(18, 18, 18, 836);

    // Tường ngăn ngang Khu Cắt/NPL với khu dưới: mở 2 cổng thông (Cổng Khu Cắt x=238..364 & Cổng Thông NPL x=618..678)
    addWall(18, 447, 238, 447);
    addWall(364, 447, 618, 447);
    addWall(678, 447, 1152, 447);
    // Biển cổng vòm KHU VỰC CẮT VẢI
    const archSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 1.15),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture(
          "KHU VỰC CẮT VẢI · POLOMIMIN | MAN PJ",
          "CHẤT LƯỢNG TỪ NHỮNG ĐƯỜNG CẮT ĐẦU TIÊN",
          "#ffffff",
          "#0f2d52",
          "#0f2d52"
        ),
        side: THREE.DoubleSide,
      })
    );
    archSign.position.set(toX(301), 4.2, toZ(447));
    scene.add(archSign);

    // Tường ngăn Khâu Cắt & Kho Vải (cửa mở thông y=168..242)
    addWall(530, 18, 530, 168);
    addWall(530, 242, 530, 447);

    // Tường phòng Thiết Kế Đi Sơ Đồ (cửa mở tại y=615..680)
    addWall(226, 447, 226, 615, 3.6);
    addWall(226, 680, 226, 836, 3.6);

    // Vách kính văn phòng (Phòng Hệ thống Ban Giám Đốc + Phòng Bán Hàng & Trưng Bày)
    addWall(226, 684, 320, 684, 3.4, 0.14, glassMat, true);
    addWall(380, 684, 540, 684, 3.4, 0.14, glassMat, true);
    addWall(600, 684, 702, 684, 3.4, 0.14, glassMat, true);
    // Cánh cửa thông giữa Phòng Hệ thống Ứng dụng & Phòng Bán Hàng (mở cửa tại y=735..805)
    addWall(472, 684, 472, 735, 3.4, 0.2, wallMat, true);
    addWall(472, 805, 472, 836, 3.4, 0.2, wallMat, true);
    addWall(702, 684, 702, 836, 3.4, 0.2, wallMat, true);

    // Dãy đèn LED trần sáng chuẩn xưởng
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
    for (let sx = 140; sx <= 1040; sx += 220) {
      for (let sy = 150; sy <= 740; sy += 240) {
        if (sx > 800 && sy < 310) continue;
        const led = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.2), ledMat);
        led.position.set(toX(sx), 5.3, toZ(sy));
        scene.add(led);
      }
    }

    // 3. KHU CẮT (2 BÀN CẮT 12M + 4 MÁY ÉP TRỤ / MỔ TRỤ / 2 ÉP NHIỆT + 2 KỆ THÀNH PHẨM)
    // Bàn cắt POLOMIMIN & MAN PJ
    addSvgBox(102, 86, 132, 272, 0.9, 0.45, tableMat, "khau-cat");
    addSvgBox(109, 102, 118, 240, 0.06, 0.93, new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.85 }), "khau-cat");
    addSvgBox(294, 86, 132, 272, 0.9, 0.45, tableMat, "khau-cat");
    addSvgBox(301, 102, 118, 240, 0.06, 0.93, new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }), "khau-cat");

    // 4 Máy chuyên dụng dọc tường trái Khu Cắt (Đỏ: Ép trụ, Xanh lá: Mổ trụ, 2 Xanh biển: Ép nhiệt)
    const machines = [
      { y: 78, color: 0xef4444 },
      { y: 150, color: 0x22c55e },
      { y: 222, color: 0x0ea5e9 },
      { y: 294, color: 0x0ea5e9 },
    ];
    machines.forEach((m) => {
      addSvgBox(30, m.y, 52, 62, 1.05, 0.525, new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.45 }), "khau-cat");
    });

    // 2 Dãy kệ chất hàng thành phẩm trong Khu Cắt (góc dưới-trái & dọc tường phải)
    addSvgBox(30, 382, 206, 20, 2.4, 1.2, shelfBlueMat, "khau-cat");
    addSvgBox(494, 246, 22, 156, 2.4, 1.2, shelfBlueMat, "khau-cat");

    const bCut = makeBadgeSprite("🤖 QL: Minh · Khu Cắt (2 Bàn + 4 Máy)", "#064e3b", "#facc15");
    bCut.position.set(toX(265), 2.8, toZ(220));
    scene.add(bCut);
    beacons.push(bCut);

    // 4. KHU KHO VẢI (3 DÃY KỆ CUỘN VẢI ĐỦ MÀU)
    const rollPalette = [0xdc2626, 0x1e3a8a, 0xf8fafc, 0x3f6212, 0x334155, 0xeab308, 0xd6d3d1];
    for (let col = 0; col < 3; col++) {
      addSvgBox(552 + col * 86, 72, 72, 186, 2.4, 1.2, shelfBlueMat, "kho-vai");
      for (let r = 0; r < 5; r++) {
        const roll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.24, 1.8, 12),
          new THREE.MeshStandardMaterial({ color: rollPalette[(col * 2 + r) % rollPalette.length], roughness: 0.75 })
        );
        roll.rotation.z = Math.PI / 2;
        roll.position.set(toX(588 + col * 86), 2.6, toZ(96 + r * 34));
        scene.add(roll);
      }
    }
    const bVai = makeBadgeSprite("🤖 QL: Lan · Khu Kho Vải (130m²)", "#0f766e", "#facc15");
    bVai.position.set(toX(675), 3.3, toZ(160));
    scene.add(bVai);
    beacons.push(bVai);

    // 5. KHU SOẠN NGUYÊN PHỤ LIỆU (CẠNH CỔNG LẤY HÀNG GC & NPL)
    addSvgBox(554, 344, 158, 72, 0.85, 0.425, tableMat, "soan-npl");
    for (let k = 0; k < 5; k++) {
      addSvgBox(752 + k * 74, 356, 60, 22, 1.8, 0.9, metalMat, "soan-npl");
      addSvgBox(752 + k * 74, 384, 60, 22, 1.8, 0.9, metalMat, "soan-npl");
    }
    const bNpl = makeBadgeSprite("🤖 QL: Lan · Khu Soạn NPL", "#0f766e", "#34d399");
    bNpl.position.set(toX(840), 2.7, toZ(380));
    scene.add(bNpl);
    beacons.push(bNpl);

    // 6. PHÒNG THIẾT KẾ ĐI SƠ ĐỒ & TẠO LỆNH CẮT (PLOTTER + 2 BÀN CAD)
    addSvgBox(42, 492, 156, 26, 1.1, 0.55, new THREE.MeshStandardMaterial({ color: 0x1e293b }), "thiet-ke-so-do");
    addSvgBox(142, 562, 58, 74, 0.82, 0.41, tableMat, "thiet-ke-so-do");
    addSvgBox(142, 658, 58, 74, 0.82, 0.41, tableMat, "thiet-ke-so-do");
    const bCad = makeBadgeSprite("🤖 QL: MIMIN Help · Sơ Đồ & Lệnh Cắt", "#312e81", "#818cf8");
    bCad.position.set(toX(120), 2.6, toZ(610));
    scene.add(bCad);
    beacons.push(bCad);

    // 7. KHU GẤP XẾP ĐÓNG GÓI THÀNH PHẨM + KỆ THÀNH PHẨM TƯỜNG TRÊN
    addSvgBox(268, 484, 234, 20, 2.5, 1.25, shelfBlueMat, "dong-goi-tp");
    addSvgBox(284, 528, 310, 48, 0.86, 0.43, tableMat, "dong-goi-tp");
    const bPack = makeBadgeSprite("🤖 QL: Lan · Gấp Xếp Đóng Gói", "#0f766e", "#facc15");
    bPack.position.set(toX(440), 2.8, toZ(545));
    scene.add(bPack);
    beacons.push(bPack);

    // 8. KHU VỰC 4 BÀN ỦI & KHUY NÚT
    for (let idx = 0; idx < 4; idx++) {
      const bx = 680 + idx * 112;
      addSvgBox(bx, 496, 78, 44, 0.9, 0.45, tableMat, "khu-ui");
      addSvgBox(bx + 82, 504, 18, 28, 0.95, 0.475, metalMat, "khu-ui");
    }
    const bUi = makeBadgeSprite("🤖 QL: Minh · 4 Bàn Ủi & Khuy Nút", "#064e3b", "#facc15");
    bUi.position.set(toX(900), 2.75, toZ(530));
    scene.add(bUi);
    beacons.push(bUi);

    // 9. PHÒNG HỆ THỐNG ỨNG DỤNG — BÀN BAN GIÁM ĐỐC GỖ NÂU + 2 BÀN ERP
    addSvgBox(
      268,
      726,
      38,
      68,
      0.85,
      0.425,
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.4 }),
      "he-thong-ung-dung"
    );
    addSvgBox(
      240,
      750,
      16,
      20,
      1.1,
      0.55,
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      "he-thong-ung-dung"
    );
    addSvgBox(328, 726, 62, 28, 0.82, 0.41, tableMat, "he-thong-ung-dung");
    addSvgBox(398, 726, 62, 28, 0.82, 0.41, tableMat, "he-thong-ung-dung");
    const monitorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.4,
    });
    addSvgBox(346, 732, 26, 4, 0.42, 1.06, monitorMat, "he-thong-ung-dung");
    addSvgBox(416, 732, 26, 4, 0.42, 1.06, monitorMat, "he-thong-ung-dung");

    // DỰNG NHÂN SỰ 3D CHUẨN 1 NGƯỜI = 1 TÀI KHOẢN HIỆN TẠI CỦA HỆ THỐNG (KHÔNG NGƯỜI ẢO)
    const seatSlots3D: Record<string, Array<{ sx: number; sy: number; rotY: number; shirt: number }>> = {
      "he-thong-ung-dung": [
        { sx: 252, sy: 760, rotY: Math.PI / 2, shirt: 0xfacc15 },
        { sx: 359, sy: 768, rotY: Math.PI, shirt: 0x0284c7 },
        { sx: 429, sy: 768, rotY: Math.PI, shirt: 0x0284c7 },
        { sx: 394, sy: 798, rotY: Math.PI, shirt: 0x38bdf8 },
      ],
      "ban-hang-trung-bay": [
        { sx: 516, sy: 766, rotY: Math.PI / 2, shirt: 0x10b981 },
        { sx: 652, sy: 766, rotY: -Math.PI / 2, shirt: 0x10b981 },
      ],
      "giao-hang-gia-cong": [
        { sx: 797, sy: 792, rotY: Math.PI, shirt: 0x10b981 },
        { sx: 892, sy: 792, rotY: Math.PI, shirt: 0xffffff },
      ],
      "khau-cat": [
        { sx: 92, sy: 180, rotY: Math.PI / 2, shirt: 0xffffff },
        { sx: 442, sy: 220, rotY: -Math.PI / 2, shirt: 0xffffff },
        { sx: 92, sy: 295, rotY: Math.PI / 2, shirt: 0xffffff },
        { sx: 442, sy: 295, rotY: -Math.PI / 2, shirt: 0xffffff },
        { sx: 264, sy: 230, rotY: 0, shirt: 0x10b981 },
      ],
      "kho-vai": [
        { sx: 630, sy: 248, rotY: 0, shirt: 0x10b981 },
        { sx: 716, sy: 248, rotY: 0, shirt: 0xffffff },
      ],
      "soan-npl": [
        { sx: 633, sy: 340, rotY: 0, shirt: 0xffffff },
        { sx: 726, sy: 380, rotY: Math.PI / 2, shirt: 0xffffff },
      ],
      "thiet-ke-so-do": [
        { sx: 126, sy: 599, rotY: Math.PI / 2, shirt: 0xffffff },
        { sx: 126, sy: 695, rotY: Math.PI / 2, shirt: 0xffffff },
      ],
      "dong-goi-tp": [
        { sx: 330, sy: 516, rotY: 0, shirt: 0xffffff },
        { sx: 440, sy: 516, rotY: 0, shirt: 0xffffff },
        { sx: 550, sy: 516, rotY: 0, shirt: 0xffffff },
      ],
      "khu-ui": [
        { sx: 736, sy: 556, rotY: Math.PI, shirt: 0xffffff },
        { sx: 844, sy: 556, rotY: Math.PI, shirt: 0xffffff },
        { sx: 952, sy: 556, rotY: Math.PI, shirt: 0xffffff },
        { sx: 1060, sy: 556, rotY: Math.PI, shirt: 0xffffff },
      ],
    };

    const currentStaffMap = staffByZoneRef.current || {};
    Object.entries(currentStaffMap).forEach(([zoneId, users]) => {
      const slots = seatSlots3D[zoneId] || [];
      users.slice(0, slots.length).forEach((u, idx) => {
        const slot = slots[idx];
        const w = createWorkerMesh(
          slot.shirt,
          0x0f172a,
          `${u.isOnline ? "🟢 " : ""}${u.name} · @${u.username}`
        );
        w.position.set(toX(slot.sx), 0, toZ(slot.sy));
        w.rotation.y = slot.rotY;
        scene.add(w);
        animatedWorkers.push(w);
      });
    });
    const bMavis = makeBadgeSprite("🤖 QL: Mavis · Ban Giám Đốc & ERP", "#1e1b4b", "#38bdf8");
    bMavis.position.set(toX(350), 2.7, toZ(760));
    scene.add(bMavis);
    beacons.push(bMavis);

    // 10. PHÒNG BÁN HÀNG & TRƯNG BÀY MẪU (AI VY)
    addSvgBox(498, 718, 178, 14, 1.8, 0.9, metalMat, "ban-hang-trung-bay");
    addSvgBox(536, 748, 102, 34, 0.85, 0.425, tableMat, "ban-hang-trung-bay");
    const bVy = makeBadgeSprite("🤖 QL: Vy · Showroom Trưng Bày", "#065f46", "#facc15");
    bVy.position.set(toX(585), 2.7, toZ(760));
    scene.add(bVy);
    beacons.push(bVy);

    // 11. KHU VỰC GIAO HÀNG GIA CÔNG + KỆ THÀNH PHẨM TƯỜNG DƯỚI (AI HÀ)
    addSvgBox(738, 736, 118, 44, 0.9, 0.45, tableMat, "giao-hang-gia-cong");
    addSvgBox(786, 806, 244, 16, 2.3, 1.15, shelfBlueMat, "giao-hang-gia-cong");
    for (let b = 0; b < 4; b++) {
      const sack = new THREE.Mesh(
        new THREE.SphereGeometry(0.48, 10, 10),
        new THREE.MeshStandardMaterial({ color: b % 2 === 0 ? 0x374151 : 0x3f6212, roughness: 0.9 })
      );
      sack.scale.set(1, 1.3, 1);
      sack.position.set(toX(984 + b * 36), 0.58, toZ(754));
      scene.add(sack);
      clickableMeshes.push({ mesh: sack, zoneId: "giao-hang-gia-cong" });
    }
    const bHa = makeBadgeSprite("🤖 QL: Hà · Giao Hàng Gia Công", "#78350f", "#facc15");
    bHa.position.set(toX(920), 2.75, toZ(755));
    scene.add(bHa);
    beacons.push(bHa);

    // Kiểm tra va chạm tường AABB để người đi không xuyên qua tường ngăn
    const hitsWall = (nx: number, nz: number) =>
      walls.some((w) => nx >= w.minX && nx <= w.maxX && nz >= w.minZ && nz <= w.maxZ);

    // MOUSE & KEYBOARD CONTROLS
    let dragging = false;
    let dragButton = 0;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cs = camStateRef.current;
      if (cameraModeRef.current === "flycam") {
        cs.flyDist = Math.max(12, Math.min(46, cs.flyDist + Math.sign(e.deltaY) * 2.2));
        return;
      }
      targetPosRef.current = null;
      const step = -Math.sign(e.deltaY) * 1.25;
      const nx = cs.x - Math.sin(cs.yaw) * step;
      const nz = cs.z - Math.cos(cs.yaw) * step;
      if (!hitsWall(nx, cs.z)) cs.x = nx;
      if (!hitsWall(cs.x, nz)) cs.z = nz;
    };
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      dragButton = e.button;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      const cs = camStateRef.current;
      if (document.pointerLockElement === renderer.domElement && cameraModeRef.current === "walk") {
        targetPosRef.current = null;
        cs.targetYaw -= e.movementX * 0.0028;
        cs.targetPitch = Math.max(-0.65, Math.min(0.55, cs.targetPitch - e.movementY * 0.0024));
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (cameraModeRef.current === "flycam") {
        cs.flyAngle -= dx * 0.006;
        return;
      }
      targetPosRef.current = null;
      if (dragButton === 2 || e.shiftKey) {
        const rightX = Math.cos(cs.yaw);
        const rightZ = -Math.sin(cs.yaw);
        const fwdX = -Math.sin(cs.yaw);
        const fwdZ = -Math.cos(cs.yaw);
        const nx = cs.x - (rightX * dx * 0.025 + fwdX * dy * 0.025);
        const nz = cs.z - (rightZ * dx * 0.025 + fwdZ * dy * 0.025);
        if (!hitsWall(nx, cs.z)) cs.x = nx;
        if (!hitsWall(cs.x, nz)) cs.z = nz;
      } else {
        cs.targetYaw -= dx * 0.0045;
        cs.targetPitch = Math.max(-0.6, Math.min(0.5, cs.targetPitch - dy * 0.0035));
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!moved && dragButton === 0) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickableMeshes.map((c) => c.mesh), false);
        if (hits.length > 0) {
          const found = clickableMeshes.find((c) => c.mesh === hits[0].object);
          if (found) {
            const wp = FACTORY_WAYPOINTS.find((w) => w.id === found.zoneId);
            if (wp) teleportTo(wp);
            else onSelectZoneRef.current(found.zoneId);
          }
        }
      }
      dragging = false;
    };
    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === renderer.domElement);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      )
        return;
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // 60FPS GAME LOOP — CẬP NHẬT MINIMAP TRỰC TIẾP QUA DOM (0 REACT RE-RENDER!)
    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const cs = camStateRef.current;

      if (cameraModeRef.current === "flycam") {
        cs.flyAngle += dt * 0.08;
        camera.position.set(
          Math.cos(cs.flyAngle) * cs.flyDist,
          cs.flyDist * 0.72,
          Math.sin(cs.flyAngle) * cs.flyDist
        );
        camera.lookAt(0, 0.5, 0);
      } else {
        const k = keysRef.current;
        const shiftBoost = k["ShiftLeft"] || k["ShiftRight"] ? 1.85 : 1;
        const speed = 6.2 * speedMultRef.current * shiftBoost * dt;
        const forwardX = -Math.sin(cs.yaw);
        const forwardZ = -Math.cos(cs.yaw);
        const rightX = Math.cos(cs.yaw);
        const rightZ = -Math.sin(cs.yaw);

        let manual = false;
        let dx = 0;
        let dz = 0;
        if (k["KeyW"] || k["ArrowUp"]) {
          dx += forwardX * speed;
          dz += forwardZ * speed;
          manual = true;
        }
        if (k["KeyS"] || k["ArrowDown"]) {
          dx -= forwardX * speed;
          dz -= forwardZ * speed;
          manual = true;
        }
        if (k["KeyA"] || k["ArrowLeft"]) {
          dx -= rightX * speed;
          dz -= rightZ * speed;
          manual = true;
        }
        if (k["KeyD"] || k["ArrowRight"]) {
          dx += rightX * speed;
          dz += rightZ * speed;
          manual = true;
        }

        if (manual) {
          targetPosRef.current = null;
          if (autoTourRef.current) {
            autoTourRef.current = false;
            setAutoTour(false);
          }
          if (!hitsWall(cs.x + dx, cs.z)) cs.x += dx;
          if (!hitsWall(cs.x, cs.z + dz)) cs.z += dz;
        } else if (targetPosRef.current) {
          const tp = targetPosRef.current;
          cs.x += (tp.x - cs.x) * Math.min(1, dt * 4.5);
          cs.z += (tp.z - cs.z) * Math.min(1, dt * 4.5);
          let diff = tp.yaw - cs.targetYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          cs.targetYaw += diff * Math.min(1, dt * 5.2);
          if (Math.hypot(tp.x - cs.x, tp.z - cs.z) < 0.14 && Math.abs(diff) < 0.05) {
            targetPosRef.current = null;
            if (autoTourRef.current) {
              autoTourWaitRef.current = 1.8;
            }
          }
        } else if (autoTourRef.current) {
          autoTourWaitRef.current -= dt;
          if (autoTourWaitRef.current <= 0) {
            autoTourIdxRef.current = (autoTourIdxRef.current + 1) % FACTORY_WAYPOINTS.length;
            const wp = FACTORY_WAYPOINTS[autoTourIdxRef.current];
            const tx = toX(wp.svgX);
            const tz = toZ(wp.svgY);
            const tyaw = Math.atan2(-(toX(wp.lookSvgX) - tx), -(toZ(wp.lookSvgY) - tz));
            targetPosRef.current = { x: tx, z: tz, yaw: tyaw };
            onSelectZoneRef.current(wp.id);
            setNearestLabel(wp.label);
          }
        }

        cs.yaw += (cs.targetYaw - cs.yaw) * Math.min(1, dt * 12);
        cs.pitch += (cs.targetPitch - cs.pitch) * Math.min(1, dt * 12);

        if (manual || targetPosRef.current) cs.walkPhase += dt * 9.0;
        const headBob = manual || targetPosRef.current ? Math.sin(cs.walkPhase) * 0.032 : 0;

        camera.position.set(cs.x, 1.65 + headBob, cs.z);
        camera.rotation.order = "YXZ";
        camera.rotation.y = cs.yaw;
        camera.rotation.x = cs.pitch;
      }

      animatedWorkers.forEach((w, idx) => {
        const armL = w.getObjectByName("armL");
        const armR = w.getObjectByName("armR");
        if (armL && armR) {
          armL.rotation.x = -Math.PI / 3 + Math.sin(t * 3.2 + idx) * 0.15;
          armR.rotation.x = -Math.PI / 3 + Math.cos(t * 3.2 + idx) * 0.15;
        }
      });

      // Cập nhật mũi tên Minimap trực tiếp qua DOM SVG (0 React state re-renders!)
      if (minimapArrowRef.current) {
        const mx = Math.max(30, Math.min(1140, toSvgX(cs.x)));
        const my = Math.max(30, Math.min(820, toSvgY(cs.z)));
        const deg = (-cs.yaw * 180) / Math.PI - 90;
        minimapArrowRef.current.setAttribute(
          "transform",
          `translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${deg.toFixed(1)})`
        );
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, []);

  const holdMove = (code: string, pressed: boolean) => {
    keysRef.current[code] = pressed;
  };

  const turnHead = (deltaRad: number) => {
    targetPosRef.current = null;
    camStateRef.current.targetYaw += deltaRad;
  };

  const toggleFirstPersonMouse = () => {
    const canvas = mountRef.current?.querySelector("canvas");
    if (!canvas) return;
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock();
    } else {
      switchCameraMode("walk");
      canvas.requestPointerLock?.();
    }
  };

  return (
    <div className="relative w-full h-[calc(100vh-190px)] min-h-[620px] rounded-2xl overflow-hidden border border-emerald-400/40 bg-slate-950 select-none">
      {/* 3D WEBGL FULL FACTORY CANVAS */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* TOP-LEFT HUD */}
      <div className="absolute top-3 left-3 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {onBackToMap && (
            <button
              type="button"
              onClick={onBackToMap}
              className="px-2.5 py-1 rounded-full bg-white text-slate-950 hover:bg-amber-300 text-[11px] font-black shadow-lg transition cursor-pointer"
            >
              ← Bản đồ 2D
            </button>
          )}
          <button
            type="button"
            onClick={() => switchCameraMode(cameraMode === "walk" ? "flycam" : "walk")}
            className={`px-2.5 py-1 rounded-full text-[11px] font-black shadow-lg border transition cursor-pointer ${
              cameraMode === "flycam"
                ? "bg-cyan-400 text-slate-950 border-cyan-200"
                : "bg-slate-950/85 text-cyan-200 border-cyan-400/50 hover:bg-cyan-500/20"
            }`}
          >
            {cameraMode === "flycam" ? "🚶 Về chế độ đi bộ" : "🚁 Bay Flycam 360°"}
          </button>
          <button
            type="button"
            onClick={toggleFirstPersonMouse}
            className={`px-2.5 py-1 rounded-full text-[11px] font-black shadow-lg border transition cursor-pointer ${
              pointerLocked
                ? "bg-rose-500 text-white border-rose-300"
                : "bg-emerald-500 text-slate-950 border-emerald-300 hover:bg-emerald-400"
            }`}
          >
            {pointerLocked ? "ESC thoát" : "👁️ Nhìn 360° tự do"}
          </button>
          <button
            type="button"
            onClick={toggleAutoTour}
            className={`px-2.5 py-1 rounded-full text-[11px] font-black shadow-lg border transition cursor-pointer ${
              autoTour
                ? "bg-amber-400 text-slate-950 border-amber-200"
                : "bg-slate-950/85 text-amber-200 border-amber-400/50 hover:bg-amber-500/20"
            }`}
          >
            {autoTour ? "⏸ Dừng Tour" : "🎬 Tour tự động"}
          </button>
          <button
            type="button"
            onClick={toggleSpeed}
            className={`px-2.5 py-1 rounded-full text-[11px] font-black shadow-lg border transition cursor-pointer ${
              speedMode === "fast"
                ? "bg-violet-400 text-slate-950 border-violet-200"
                : "bg-slate-950/85 text-slate-200 border-white/20 hover:bg-white/15"
            }`}
            title="Chuyển tốc độ đi bộ (hoặc giữ phím Shift)"
          >
            {speedMode === "fast" ? "🏃 Chạy 2x" : "🚶 Đi thường"}
          </button>
          <button
            type="button"
            onClick={() => turnHead(0.55)}
            className="px-2 py-1 rounded-full bg-slate-950/85 hover:bg-emerald-600 text-white border border-white/20 text-[10px] font-bold cursor-pointer"
          >
            ↺ Trái
          </button>
          <button
            type="button"
            onClick={() => turnHead(-0.55)}
            className="px-2 py-1 rounded-full bg-slate-950/85 hover:bg-emerald-600 text-white border border-white/20 text-[10px] font-bold cursor-pointer"
          >
            ↻ Phải
          </button>
        </div>
        <div className="pointer-events-none inline-flex items-center gap-1.5 self-start rounded-full bg-slate-950/85 border border-amber-300/60 px-3 py-0.5 text-[10px] font-extrabold text-amber-200 shadow">
          <Compass className="w-3 h-3 text-emerald-400" />
          {nearestLabel} · Có va chạm tường thật
        </div>
      </div>

      {/* TOP-RIGHT 9-ZONE TELEPORT WAYPOINTS */}
      <div className="absolute top-3 right-3 flex flex-wrap justify-end gap-1 max-w-[440px]">
        {FACTORY_WAYPOINTS.map((wp) => {
          const active = activeZoneId === wp.id;
          return (
            <button
              key={wp.id}
              type="button"
              onClick={() => teleportTo(wp)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 ${
                active
                  ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                  : "bg-slate-950/80 hover:bg-emerald-600/85 text-white border-white/20"
              }`}
            >
              <Navigation className="w-2.5 h-2.5" />
              {wp.label}
            </button>
          );
        })}
      </div>

      {/* BOTTOM-LEFT ON-SCREEN D-PAD */}
      <div className="absolute bottom-3 left-3 grid grid-cols-3 gap-1 bg-slate-950/80 p-1.5 rounded-xl border border-white/15 backdrop-blur-xs">
        <div />
        <button
          type="button"
          onPointerDown={() => holdMove("KeyW", true)}
          onPointerUp={() => holdMove("KeyW", false)}
          onPointerLeave={() => holdMove("KeyW", false)}
          className="w-9 h-9 rounded-lg bg-white/15 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
          title="Đi tới (W)"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <div />
        <button
          type="button"
          onPointerDown={() => holdMove("KeyA", true)}
          onPointerUp={() => holdMove("KeyA", false)}
          onPointerLeave={() => holdMove("KeyA", false)}
          className="w-9 h-9 rounded-lg bg-white/15 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
          title="Sang trái (A)"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onPointerDown={() => holdMove("KeyS", true)}
          onPointerUp={() => holdMove("KeyS", false)}
          onPointerLeave={() => holdMove("KeyS", false)}
          className="w-9 h-9 rounded-lg bg-white/15 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
          title="Lùi lại (S)"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          onPointerDown={() => holdMove("KeyD", true)}
          onPointerUp={() => holdMove("KeyD", false)}
          onPointerLeave={() => holdMove("KeyD", false)}
          className="w-9 h-9 rounded-lg bg-white/15 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
          title="Sang phải (D)"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* BOTTOM-RIGHT LIVE 2D MINIMAP RADAR (ĐỒNG BỘ 1:1 VỚI BẢN ĐỒ 2D) */}
      <div className="absolute bottom-3 right-3 w-[220px] sm:w-[250px] rounded-xl border border-emerald-400/50 bg-slate-950/88 backdrop-blur-md p-2 shadow-2xl">
        <div className="flex items-center justify-between text-[9px] font-black text-emerald-300 mb-1 px-0.5">
          <span>📍 MINIMAP 2D (1.000M²)</span>
          <span className="text-amber-300">Bấm để dịch chuyển</span>
        </div>
        <svg viewBox="0 0 1180 860" className="w-full h-auto rounded bg-[#051a12]">
          {/* Khung xưởng chữ L */}
          <polygon
            points="18,18 818,18 818,306 1152,306 1152,836 18,836"
            fill="#148041"
            stroke="#e2e8f0"
            strokeWidth="12"
          />
          {/* Tường ngăn chính (mở 2 cổng: Khu Cắt x=238..364 & Cổng Thông NPL x=618..678) */}
          <line x1="18" y1="447" x2="238" y2="447" stroke="#ffffff" strokeWidth="10" />
          <line x1="364" y1="447" x2="618" y2="447" stroke="#ffffff" strokeWidth="10" />
          <line x1="678" y1="447" x2="1152" y2="447" stroke="#ffffff" strokeWidth="10" />
          <line x1="530" y1="18" x2="530" y2="168" stroke="#ffffff" strokeWidth="10" />
          <line x1="530" y1="242" x2="530" y2="447" stroke="#ffffff" strokeWidth="10" />
          <line x1="226" y1="447" x2="226" y2="836" stroke="#ffffff" strokeWidth="8" />
          <line x1="226" y1="684" x2="702" y2="684" stroke="#38bdf8" strokeWidth="8" />
          {/* Lối đi chính vạch vàng */}
          <line x1="230" y1="652" x2="1146" y2="652" stroke="#facc15" strokeWidth="10" strokeDasharray="24 14" />
          {/* 2 Cổng đỏ bên phải */}
          <rect x="1136" y="340" width="24" height="72" fill="#ef4444" />
          <rect x="1136" y="616" width="24" height="72" fill="#ef4444" />
          {/* Các chấm dịch chuyển nhanh trên Minimap */}
          {FACTORY_WAYPOINTS.map((wp) => (
            <circle
              key={wp.id}
              cx={wp.svgX}
              cy={wp.svgY}
              r={activeZoneId === wp.id ? 26 : 18}
              fill={activeZoneId === wp.id ? "#facc15" : "rgba(255,255,255,0.45)"}
              className="cursor-pointer hover:fill-amber-300"
              onClick={() => teleportTo(wp)}
            >
              <title>{wp.label}</title>
            </circle>
          ))}
          {/* Mũi tên vị trí & hướng nhìn thực tế (cập nhật trực tiếp qua DOM — 0 lag!) */}
          <g ref={minimapArrowRef} transform="translate(1110, 652) rotate(180)">
            {/* Chùm tia tầm nhìn (FOV cone) */}
            <path d="M 0 0 L 120 -65 L 120 65 Z" fill="rgba(250, 204, 21, 0.28)" />
            <circle cx="0" cy="0" r="24" fill="#ef4444" stroke="#ffffff" strokeWidth="8" />
            <polygon points="36,0 -10,-16 -10,16" fill="#fef08a" />
          </g>
        </svg>
      </div>
    </div>
  );
}
