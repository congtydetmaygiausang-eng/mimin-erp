"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Compass, Navigation } from "lucide-react";

export interface FactoryWaypoint {
  id: string;
  label: string;
  x: number;
  z: number;
  lookX: number;
  lookZ: number;
  agentLabel: string;
}

// 9 điểm dịch chuyển đúng hành trình tham quan từ Cổng chính (z=+19) vào tới Khu Cắt & Kho Vải (z=-17)
export const FACTORY_WAYPOINTS: FactoryWaypoint[] = [
  {
    id: "giao-hang-gia-cong",
    label: "1. Cổng & Giao Nhận GC",
    x: 0.4,
    z: 16.5,
    lookX: -5.5,
    lookZ: 12.0,
    agentLabel: "QL: Hà",
  },
  {
    id: "khu-ui",
    label: "2. Khuy Nút & 4 Bàn Ủi",
    x: -0.4,
    z: 13.5,
    lookX: 5.5,
    lookZ: 11.5,
    agentLabel: "QL: Minh",
  },
  {
    id: "soan-npl",
    label: "3. Khu Soạn NPL",
    x: 5.5,
    z: 7.5,
    lookX: 11.5,
    lookZ: 7.5,
    agentLabel: "QL: Lan",
  },
  {
    id: "ban-hang-trung-bay",
    label: "4. Phòng Trưng Bày",
    x: 0.2,
    z: 3.2,
    lookX: -5.8,
    lookZ: 2.5,
    agentLabel: "QL: Vy",
  },
  {
    id: "he-thong-ung-dung",
    label: "5. Phòng MIMIN ERP",
    x: 0.2,
    z: -2.0,
    lookX: -5.8,
    lookZ: -2.6,
    agentLabel: "QL: Mavis",
  },
  {
    id: "dong-goi-tp",
    label: "6. Gấp Xếp Đóng Gói",
    x: -0.2,
    z: 0.5,
    lookX: 6.0,
    lookZ: 0.0,
    agentLabel: "QL: Lan",
  },
  {
    id: "thiet-ke-so-do",
    label: "7. Phòng Sơ Đồ & Lệnh Cắt",
    x: -0.4,
    z: -8.2,
    lookX: -6.2,
    lookZ: -8.5,
    agentLabel: "QL: MIMIN Help",
  },
  {
    id: "khau-cat",
    label: "8. Khu Vực Cắt Vải (2 Bàn)",
    x: -1.5,
    z: -12.2,
    lookX: -2.0,
    lookZ: -17.5,
    agentLabel: "QL: Minh",
  },
  {
    id: "kho-vai",
    label: "9. Khu Vực Kho Vải",
    x: 4.5,
    z: -16.0,
    lookX: 10.5,
    lookZ: -16.0,
    agentLabel: "QL: Lan",
  },
];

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
  ctx.fillRect(0, 0, canvas.width, 34);
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
  ctx.fillStyle = titleColor;
  ctx.font = "900 52px sans-serif";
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
  ctx.font = "900 34px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 280, 66);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.5, 0.58, 1);
  return sprite;
}

function createWorkerMesh(
  shirtColor: number,
  pantsColor: number,
  label: string
): THREE.Group {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });

  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.78, 10), legMat);
  leftLeg.position.set(-0.12, 0.39, 0);
  const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.78, 10), legMat);
  rightLeg.position.set(0.12, 0.39, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.26), shirtMat);
  torso.position.set(0, 1.07, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), skinMat);
  head.position.set(0, 1.54, 0);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.set(0, 1.56, 0);

  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.48, 8), shirtMat);
  leftArm.position.set(-0.29, 1.05, 0.12);
  leftArm.rotation.x = -Math.PI / 3;
  leftArm.name = "armL";
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.48, 8), shirtMat);
  rightArm.position.set(0.29, 1.05, 0.12);
  rightArm.rotation.x = -Math.PI / 3;
  rightArm.name = "armR";

  const badge = makeBadgeSprite(label, "rgba(2, 44, 34, 0.92)", "#34d399");
  badge.position.set(0, 2.08, 0);
  badge.scale.set(1.85, 0.44, 1);

  g.add(leftLeg, rightLeg, torso, head, hair, leftArm, rightArm, badge);
  return g;
}

export function FactoryWalkthrough3DGame({
  activeZoneId,
  onSelectZone,
  onBackToMap,
}: {
  activeZoneId: string;
  onSelectZone: (zoneId: string) => void;
  onBackToMap?: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const targetPosRef = useRef<{ x: number; z: number; yaw: number } | null>(null);
  // Xuất phát ngay Cổng chính (z=+18.5) nhìn thẳng vào dọc nhà xưởng giống video
  const camStateRef = useRef({
    x: 0,
    z: 18.5,
    yaw: 0,
    pitch: -0.05,
    targetYaw: 0,
    targetPitch: -0.05,
    walkPhase: 0,
  });
  const [nearestLabel, setNearestLabel] = useState<string>("Cổng chính · Lối vào xưởng 1.000m²");
  const [pointerLocked, setPointerLocked] = useState(false);

  const teleportTo = (wp: FactoryWaypoint) => {
    const dx = wp.lookX - wp.x;
    const dz = wp.lookZ - wp.z;
    const yaw = Math.atan2(-dx, -dz);
    targetPosRef.current = { x: wp.x, z: wp.z, yaw };
    onSelectZone(wp.id);
    setNearestLabel(wp.label);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbeafe);
    scene.fog = new THREE.Fog(0xdbeafe, 28, 62);

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(0, 1.65, 18.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Ánh sáng xưởng LED trắng sáng tự nhiên
    const hemi = new THREE.HemisphereLight(0xffffff, 0x166534, 1.2);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    dir.position.set(8, 16, 10);
    scene.add(dir);

    // 1. SÀN EPOXY XANH LÁ TOÀN NHÀ MÁY 1.000M² (26m x 44m) + VẠCH VÀNG LỐI ĐI CHÍNH
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1b9650,
      roughness: 0.32,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 46), floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const mainLineL = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 34), yellowMat);
    mainLineL.rotation.x = -Math.PI / 2;
    mainLineL.position.set(-2.3, 0.01, 4);
    const mainLineR = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 34), yellowMat);
    mainLineR.rotation.x = -Math.PI / 2;
    mainLineR.position.set(2.3, 0.01, 4);
    scene.add(mainLineL, mainLineR);

    // 2. VỎ NHÀ XƯỞNG, KHUNG KÈO THÉP & ĐÈN LED TUÝP DỌC 42M
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.34,
      roughness: 0.1,
      metalness: 0.2,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });

    const outerLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 46), wallMat);
    outerLeftWall.position.set(-9.5, 3.1, 0);
    const outerRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 46), wallMat);
    outerRightWall.position.set(13.8, 3.1, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(24, 6.2, 0.3), wallMat);
    backWall.position.set(2.1, 3.1, -22.5);
    const roof = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 46),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, side: THREE.DoubleSide })
    );
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 6.2;
    scene.add(outerLeftWall, outerRightWall, backWall, roof);

    // Cổng xếp trắng mặt tiền (z = +20.5)
    const gateL = new THREE.Mesh(new THREE.BoxGeometry(6.8, 6.2, 0.3), wallMat);
    gateL.position.set(-6.1, 3.1, 20.5);
    const gateR = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.2, 0.3), wallMat);
    gateR.position.set(8.55, 3.1, 20.5);
    scene.add(gateL, gateR);

    // =========================================================================
    // BỨC TƯỜNG NGĂN PHÒNG THỰC TẾ TRONG XƯỞNG (KHỚP VIDEO 1:26)
    // =========================================================================
    const greenSteelMat = new THREE.MeshStandardMaterial({ color: 0x15803d, metalness: 0.4, roughness: 0.5 });

    // 1. Bức tường ngăn ngang giữa Khu Đóng Gói/Sơ Đồ và Khu Cắt Vải (z = -10.8) — có cổng vòm mở rộng giữa lối đi
    const cutWallLeft = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.0, 0.3), wallMat);
    cutWallLeft.position.set(-7.4, 3.0, -10.8);
    const cutWallRight = new THREE.Mesh(new THREE.BoxGeometry(9.6, 6.0, 0.3), wallMat);
    cutWallRight.position.set(8.8, 3.0, -10.8);
    const cutWallHeader = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.8, 0.32), wallMat);
    cutWallHeader.position.set(-0.6, 5.1, -10.8);
    scene.add(cutWallLeft, cutWallRight, cutWallHeader);

    // 2. Bức tường dọc ngăn giữa Khu Cắt Vải và Kho Vải (x = +5.6, z = -11..-22) — có cửa mở thông ở giữa (z=-15..-18)
    const vaiWallFront = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.0, 4.0), wallMat);
    vaiWallFront.position.set(5.6, 3.0, -12.8);
    const vaiWallBack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.0, 4.4), wallMat);
    vaiWallBack.position.set(5.6, 3.0, -20.2);
    const vaiDoorHeader = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 3.4), wallMat);
    vaiDoorHeader.position.set(5.6, 4.9, -16.4);
    scene.add(vaiWallFront, vaiWallBack, vaiDoorHeader);

    // 3. Bức tường phòng Thiết Kế Đi Sơ Đồ & Tạo Lệnh Cắt (z = -5.5..-10.6, bên trái) — có cửa mở vào hành lang
    const cadWallFront = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.8, 0.22), wallMat);
    cadWallFront.position.set(-6.2, 1.9, -5.5);
    const cadWallRightA = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.8, 2.2), wallMat);
    cadWallRightA.position.set(-2.9, 1.9, -6.6);
    const cadWallRightB = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.8, 1.4), wallMat);
    cadWallRightB.position.set(-2.9, 1.9, -9.9);
    const cadCeiling = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.2, 5.2), wallMat);
    cadCeiling.position.set(-6.2, 3.8, -8.1);
    scene.add(cadWallFront, cadWallRightA, cadWallRightB, cadCeiling);

    // 4. Vách tường sắt xanh ngăn Khâu Ủi & Khu Soạn Nguyên Phụ Liệu (x = +8.8, z = +18..+5) — có cửa sắt xanh mở ở z=+7..+9.5
    const nplWallFront = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 8.2), greenSteelMat);
    nplWallFront.position.set(8.8, 1.8, 14.2);
    const nplWallBack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 2.2), greenSteelMat);
    nplWallBack.position.set(8.8, 1.8, 5.6);
    scene.add(nplWallFront, nplWallBack);

    // 5. Vách tường ngăn khối văn phòng kính với Khu Giao Nhận (z = +5.2, bên trái)
    const officeSouthWall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 4.8, 0.24), wallMat);
    officeSouthWall.position.set(-6.2, 2.4, 5.2);
    scene.add(officeSouthWall);

    // Khung kèo thép & dãy đèn LED tuýp
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5, roughness: 0.4 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
    for (let z = -20; z <= 18; z += 4.8) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.22, 0.22), beamMat);
      beam.position.set(2.1, 5.85, z);
      scene.add(beam);
      for (const lx of [-5.0, 0, 5.5, 10.5]) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 2.4), ledMat);
        led.position.set(lx, 5.65, z);
        scene.add(led);
      }
    }

    const clickableMeshes: Array<{ mesh: THREE.Object3D; zoneId: string }> = [];
    const animatedWorkers: THREE.Group[] = [];
    const beacons: THREE.Sprite[] = [];
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.5 });

    // =========================================================================
    // KHU 1 (BÊN TRÁI CỔNG VÀO, z=+18..+7): KHU GIAO NHẬN HÀNG GIA CÔNG (AI HÀ)
    // =========================================================================
    const signGiaCong = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 1.5),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture(
          "KHU VỰC GIAO NHẬN HÀNG · MAY THÀNH PHẨM",
          "MAN PJ  |  POLOMIMIN  ·  QL vận hành: AI Hà"
        ),
      })
    );
    signGiaCong.position.set(-9.3, 4.1, 13.0);
    signGiaCong.rotation.y = Math.PI / 2;
    scene.add(signGiaCong);

    const sackMat1 = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.92 });
    const sackMat2 = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.92 });
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 6; i++) {
        const sack = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 12, 10),
          (i + r) % 2 === 0 ? sackMat1 : sackMat2
        );
        sack.scale.set(1.0, 1.32, 1.0);
        sack.position.set(-4.0 - r * 1.4, 0.65, 17.5 - i * 1.65);
        scene.add(sack);
        clickableMeshes.push({ mesh: sack, zoneId: "giao-hang-gia-cong" });
      }
    }
    const wGc = createWorkerMesh(0x10b981, 0x0f172a, "@giaonhan_gc · Giao nhận");
    wGc.position.set(-3.1, 0, 12.2);
    wGc.rotation.y = -Math.PI / 2;
    scene.add(wGc);
    animatedWorkers.push(wGc);

    const bGc = makeBadgeSprite("🤖 QL: Hà · Giao Nhận Gia Công", "#78350f", "#facc15");
    bGc.position.set(-5.0, 2.75, 13.0);
    scene.add(bGc);
    beacons.push(bGc);

    // =========================================================================
    // KHU 2 (BÊN PHẢI CỔNG VÀO, z=+18..+8): 3 MÁY KHUY NÚT & 4 BÀN ỦI (AI MINH)
    // =========================================================================
    const signUi = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 1.5),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture(
          "POLOMIMIN · CHUẨN BỊ TRƯỚC KHI ỦI & THAO TÁC ỦI",
          "1. Phân loại · 2. Ủi cổ/tay/thân · 3. Xếp kệ theo màu"
        ),
      })
    );
    signUi.position.set(8.6, 4.1, 13.0);
    signUi.rotation.y = -Math.PI / 2;
    scene.add(signUi);

    // 3 Máy khuy nút sát vạch vàng phải
    for (let i = 0; i < 3; i++) {
      const z = 16.8 - i * 1.85;
      const tbl = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 1.45), tableMat);
      tbl.position.set(3.4, 0.85, z);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 1.15), metalMat);
      base.position.set(3.4, 0.41, z);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.36, 0.58),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
      );
      head.position.set(3.4, 1.07, z);
      scene.add(tbl, base, head);
      clickableMeshes.push({ mesh: tbl, zoneId: "khu-ui" });
    }
    // 4 Bàn ủi hơi công nghiệp phía sau hàng khuy nút
    const poloColors = [0xd6d3d1, 0x1e3a8a, 0x3f6212, 0x111827, 0xf8fafc];
    for (let i = 0; i < 4; i++) {
      const z = 17.0 - i * 2.15;
      const ironTbl = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 1.65), tableMat);
      ironTbl.position.set(6.8, 0.9, z);
      const ironLeg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.86, 1.35), metalMat);
      ironLeg.position.set(6.8, 0.43, z);
      scene.add(ironTbl, ironLeg);
      clickableMeshes.push({ mesh: ironTbl, zoneId: "khu-ui" });
      if (i === 1 || i === 2) {
        const wIron = createWorkerMesh(0xffffff, 0x0f172a, `@to_ui_0${i} · Thợ Ủi`);
        wIron.position.set(5.5, 0, z);
        wIron.rotation.y = Math.PI / 2;
        scene.add(wIron);
        animatedWorkers.push(wIron);
      }
    }
    // Kệ hàng sau ủi đủ 5 màu
    for (let i = 0; i < 4; i++) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.9), tableMat);
      rack.position.set(3.5, 0.55, 11.2 - i * 1.0);
      const stack = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.4, 0.72),
        new THREE.MeshStandardMaterial({ color: poloColors[i] })
      );
      stack.position.set(3.5, 1.3, 11.2 - i * 1.0);
      scene.add(rack, stack);
      clickableMeshes.push({ mesh: rack, zoneId: "khu-ui" });
    }
    const bUi = makeBadgeSprite("🤖 QL: Minh · Khuy Nút & 4 Bàn Ủi", "#064e3b", "#facc15");
    bUi.position.set(5.5, 2.75, 13.0);
    scene.add(bUi);
    beacons.push(bUi);

    // =========================================================================
    // KHU 3 (RẼ PHẢI SAU KHÂU ỦI, x=+9..+13.5, z=+10..+5): KHU SOẠN NPL (AI LAN)
    // =========================================================================
    for (let i = 0; i < 3; i++) {
      const nplShelf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 1.9), tableMat);
      nplShelf.position.set(12.2, 1.05, 9.5 - i * 2.2);
      scene.add(nplShelf);
      clickableMeshes.push({ mesh: nplShelf, zoneId: "soan-npl" });
    }
    const bNpl = makeBadgeSprite("🤖 QL: Lan · Khu Soạn NPL", "#0f766e", "#34d399");
    bNpl.position.set(11.0, 2.65, 7.5);
    scene.add(bNpl);
    beacons.push(bNpl);

    // =========================================================================
    // KHU 4 & 5 (BÊN TRÁI HÀNH LANG GIỮA, z=+5..-5): 2 PHÒNG KÍNH TRƯNG BÀY & MIMIN ERP
    // =========================================================================
    // Vách kính khung trắng mặt tiền phòng văn phòng
    const glassFront = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 10.4), glassMat);
    glassFront.position.set(-2.9, 1.8, 0.0);
    const officeHeader = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.2, 10.6), frameMat);
    officeHeader.position.set(-6.2, 4.2, 0.0);
    const dividerWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.6, 0.16), frameMat);
    dividerWall.position.set(-6.2, 1.8, 0.0);
    scene.add(glassFront, officeHeader, dividerWall);

    // Phòng 4 (z=+5..0): Phòng Bán Hàng & Trưng Bày Mẫu (AI Vy)
    const showroomTable = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 1.2), tableMat);
    showroomTable.position.set(-5.8, 0.42, 2.6);
    scene.add(showroomTable);
    clickableMeshes.push({ mesh: showroomTable, zoneId: "ban-hang-trung-bay" });
    const wVy = createWorkerMesh(0x059669, 0x0f172a, "@sale_showroom · Tư vấn");
    wVy.position.set(-4.5, 0, 2.6);
    wVy.rotation.y = Math.PI / 2;
    scene.add(wVy);
    animatedWorkers.push(wVy);

    const bVy = makeBadgeSprite("🤖 QL: Vy · Phòng Trưng Bày Mẫu", "#065f46", "#facc15");
    bVy.position.set(-5.6, 2.75, 2.6);
    scene.add(bVy);
    beacons.push(bVy);

    // Phòng 5 (z=0..-5): Phòng Hệ Thống Ứng Dụng MIMIN ERP (đèn LED hộp PJ MAN PJ + bàn máy tính)
    const ledLogoManPj = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 1.2),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("PJ  ·  MAN PJ", "PHÒNG HỆ THỐNG MIMIN ERP", "#ffffff", "#06b6d4", "#0A4F3C"),
      })
    );
    ledLogoManPj.position.set(-9.25, 2.4, -2.5);
    ledLogoManPj.rotation.y = Math.PI / 2;
    scene.add(ledLogoManPj);

    const erpDesk = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.82, 3.6), tableMat);
    erpDesk.position.set(-4.2, 0.41, -2.5);
    scene.add(erpDesk);
    clickableMeshes.push({ mesh: erpDesk, zoneId: "he-thong-ung-dung" });
    for (let m = 0; m < 3; m++) {
      const monitor = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.42, 0.68),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x0ea5e9, emissiveIntensity: 0.45 })
      );
      monitor.position.set(-4.0, 1.08, -1.4 - m * 1.1);
      scene.add(monitor);
    }
    const wErp = createWorkerMesh(0x0284c7, 0x0f172a, "@sang · Điều hành ERP");
    wErp.position.set(-5.4, 0, -2.5);
    wErp.rotation.y = Math.PI / 2;
    scene.add(wErp);
    animatedWorkers.push(wErp);

    const bMavis = makeBadgeSprite("🤖 QL: Mavis · Phòng MIMIN ERP", "#1e1b4b", "#38bdf8");
    bMavis.position.set(-5.6, 2.75, -2.5);
    scene.add(bMavis);
    beacons.push(bMavis);

    // =========================================================================
    // KHU 6 (BÊN PHẢI HÀNH LANG GIỮA, z=+5..-6): GẤP XẾP ĐÓNG GÓI & KỆ KHO TP (AI LAN)
    // =========================================================================
    const packTable = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.86, 5.4), tableMat);
    packTable.position.set(5.2, 0.43, 0.0);
    scene.add(packTable);
    clickableMeshes.push({ mesh: packTable, zoneId: "dong-goi-tp" });

    // Kệ kho thành phẩm cao kịch trần sát tường phải
    for (let i = 0; i < 4; i++) {
      const tpRack = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.6, 2.3), metalMat);
      tpRack.position.set(12.2, 1.8, 3.6 - i * 2.5);
      scene.add(tpRack);
      clickableMeshes.push({ mesh: tpRack, zoneId: "dong-goi-tp" });
    }
    const wPack = createWorkerMesh(0xffffff, 0x1e293b, "@dinh · Đóng gói Ri");
    wPack.position.set(3.5, 0, -0.5);
    wPack.rotation.y = Math.PI / 2;
    scene.add(wPack);
    animatedWorkers.push(wPack);

    const bPack = makeBadgeSprite("🤖 QL: Lan · Đóng Gói Thành Phẩm", "#0f766e", "#facc15");
    bPack.position.set(5.4, 2.75, 0.0);
    scene.add(bPack);
    beacons.push(bPack);

    // =========================================================================
    // KHU 7 (CUỐI HÀNH LANG BÊN TRÁI, z=-6..-10.5): PHÒNG THIẾT KẾ ĐI SƠ ĐỒ & TẠO LỆNH CẮT
    // =========================================================================
    const plotter = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.05, 0.75),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
    );
    plotter.position.set(-6.4, 0.52, -9.8);
    const cadDesk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.82, 1.1), tableMat);
    cadDesk.position.set(-5.8, 0.41, -7.6);
    scene.add(plotter, cadDesk);
    clickableMeshes.push({ mesh: plotter, zoneId: "thiet-ke-so-do" });
    clickableMeshes.push({ mesh: cadDesk, zoneId: "thiet-ke-so-do" });

    const bCad = makeBadgeSprite("🤖 QL: MIMIN Help · Sơ Đồ & Lệnh Cắt", "#312e81", "#818cf8");
    bCad.position.set(-5.8, 2.7, -8.2);
    scene.add(bCad);
    beacons.push(bCad);

    // =========================================================================
    // CỔNG VÒM BIỂN "KHU VỰC CẮT VẢI" (z = -10.8)
    // =========================================================================
    const archBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 1.7),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture(
          "KHU VỰC CẮT VẢI · POLOMIMIN | MAN PJ",
          "CHẤT LƯỢNG TỪ NHỮNG ĐƯỜNG CẮT ĐẦU TIÊN",
          "#ffffff",
          "#0f2d52",
          "#0f2d52"
        ),
      })
    );
    archBanner.position.set(-1.5, 4.4, -10.8);
    scene.add(archBanner);

    // =========================================================================
    // KHU 8 (z=-11.5..-21.5): KHU VỰC CẮT VẢI — 2 BÀN CẮT 10M POLOMIMIN & MAN PJ
    // =========================================================================
    const cutTbl1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 9.2), tableMat);
    cutTbl1.position.set(-4.6, 0.45, -16.5);
    const fabric1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.08, 8.6),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.85 })
    );
    fabric1.position.set(-4.6, 0.94, -16.5);

    const cutTbl2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 9.2), tableMat);
    cutTbl2.position.set(0.6, 0.45, -16.5);
    const fabric2 = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.08, 8.6),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
    );
    fabric2.position.set(0.6, 0.94, -16.5);

    scene.add(cutTbl1, fabric1, cutTbl2, fabric2);
    clickableMeshes.push({ mesh: cutTbl1, zoneId: "khau-cat" });
    clickableMeshes.push({ mesh: cutTbl2, zoneId: "khau-cat" });

    const wCut1 = createWorkerMesh(0xffffff, 0x0f172a, "@khang · Bàn cắt POLOMIMIN");
    wCut1.position.set(-2.9, 0, -15.5);
    wCut1.rotation.y = -Math.PI / 2;
    const wCut2 = createWorkerMesh(0xffffff, 0x0f172a, "@cat_manpj · Bàn cắt MAN PJ");
    wCut2.position.set(2.3, 0, -17.0);
    wCut2.rotation.y = -Math.PI / 2;
    scene.add(wCut1, wCut2);
    animatedWorkers.push(wCut1, wCut2);

    const bCut = makeBadgeSprite("🤖 QL: Minh · 2 Bàn Cắt POLOMIMIN & MAN PJ", "#064e3b", "#facc15");
    bCut.position.set(-2.0, 2.95, -15.8);
    scene.add(bCut);
    beacons.push(bCut);

    // =========================================================================
    // KHU 9 (CỬA RẼ PHẢI KHU CẮT, x=+6.5..+13.2, z=-11.5..-21.5): KHO VẢI (AI LAN)
    // =========================================================================
    const rollColors = [0x991b1b, 0x1e3a8a, 0x111827, 0xd6d3d1, 0x3f6212, 0x475569];
    for (let col = 0; col < 3; col++) {
      for (let r = 0; r < 5; r++) {
        const roll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.28, 1.55, 12),
          new THREE.MeshStandardMaterial({
            color: rollColors[(col + r) % rollColors.length],
            roughness: 0.75,
          })
        );
        roll.rotation.z = Math.PI / 2;
        roll.position.set(8.2 + col * 2.0, 0.35 + (r % 2) * 0.55, -12.5 - r * 1.85);
        scene.add(roll);
        clickableMeshes.push({ mesh: roll, zoneId: "kho-vai" });
      }
    }
    const bVai = makeBadgeSprite("🤖 QL: Lan · Khu Vực Kho Vải (130m²)", "#0f766e", "#facc15");
    bVai.position.set(10.0, 2.8, -16.0);
    scene.add(bVai);
    beacons.push(bVai);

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
      targetPosRef.current = null;
      const cs = camStateRef.current;
      const step = -Math.sign(e.deltaY) * 1.35;
      cs.x += -Math.sin(cs.yaw) * step;
      cs.z += -Math.cos(cs.yaw) * step;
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
      // Chế độ khoá chuột nhìn 360° như người thật (không cần giữ nút chuột)
      if (document.pointerLockElement === renderer.domElement) {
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
      targetPosRef.current = null;
      if (dragButton === 2 || e.shiftKey) {
        const rightX = Math.cos(cs.yaw);
        const rightZ = -Math.sin(cs.yaw);
        const fwdX = -Math.sin(cs.yaw);
        const fwdZ = -Math.cos(cs.yaw);
        cs.x -= rightX * dx * 0.025 + fwdX * dy * 0.025;
        cs.z -= rightZ * dx * 0.025 + fwdZ * dy * 0.025;
      } else {
        cs.targetYaw -= dx * 0.0045;
        cs.targetPitch = Math.max(-0.6, Math.min(0.5, cs.targetPitch - dy * 0.0035));
      }
    };
    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === renderer.domElement);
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
            else onSelectZone(found.zoneId);
          }
        }
      }
      dragging = false;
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

    // 60FPS GAME LOOP
    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      const cs = camStateRef.current;
      const speed = 6.2 * dt;
      const forwardX = -Math.sin(cs.yaw);
      const forwardZ = -Math.cos(cs.yaw);
      const rightX = Math.cos(cs.yaw);
      const rightZ = -Math.sin(cs.yaw);

      const k = keysRef.current;
      let manual = false;
      if (k["KeyW"] || k["ArrowUp"]) {
        cs.x += forwardX * speed;
        cs.z += forwardZ * speed;
        manual = true;
      }
      if (k["KeyS"] || k["ArrowDown"]) {
        cs.x -= forwardX * speed;
        cs.z -= forwardZ * speed;
        manual = true;
      }
      if (k["KeyA"] || k["ArrowLeft"]) {
        cs.x -= rightX * speed;
        cs.z -= rightZ * speed;
        manual = true;
      }
      if (k["KeyD"] || k["ArrowRight"]) {
        cs.x += rightX * speed;
        cs.z += rightZ * speed;
        manual = true;
      }

      if (manual) {
        targetPosRef.current = null;
      } else if (targetPosRef.current) {
        const tp = targetPosRef.current;
        cs.x += (tp.x - cs.x) * 0.1;
        cs.z += (tp.z - cs.z) * 0.1;
        let diff = tp.yaw - cs.targetYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        cs.targetYaw += diff * 0.12;
        if (Math.hypot(tp.x - cs.x, tp.z - cs.z) < 0.08 && Math.abs(diff) < 0.03) {
          targetPosRef.current = null;
        }
      }

      cs.yaw += (cs.targetYaw - cs.yaw) * 0.22;
      cs.pitch += (cs.targetPitch - cs.pitch) * 0.22;

      cs.x = Math.max(-8.2, Math.min(12.2, cs.x));
      cs.z = Math.max(-21.2, Math.min(19.5, cs.z));

      // Nhịp bước chân người thật (head-bob nhẹ khi đang di chuyển)
      if (manual || targetPosRef.current) {
        cs.walkPhase += dt * 9.5;
      }
      const headBob = manual || targetPosRef.current ? Math.sin(cs.walkPhase) * 0.045 : 0;

      camera.position.set(cs.x, 1.65 + headBob, cs.z);
      camera.rotation.order = "YXZ";
      camera.rotation.y = cs.yaw;
      camera.rotation.x = cs.pitch;

      animatedWorkers.forEach((w, idx) => {
        const armL = w.getObjectByName("armL");
        const armR = w.getObjectByName("armR");
        if (armL && armR) {
          armL.rotation.x = -Math.PI / 3 + Math.sin(t * 3.5 + idx) * 0.18;
          armR.rotation.x = -Math.PI / 3 + Math.cos(t * 3.5 + idx) * 0.18;
        }
      });
      beacons.forEach((b, idx) => {
        b.position.y = 2.75 + Math.sin(t * 2.1 + idx) * 0.1;
      });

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
  }, [onSelectZone]);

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
              ← Bản đồ 2D 1.000m²
            </button>
          )}
          <button
            type="button"
            onClick={toggleFirstPersonMouse}
            className={`px-2.5 py-1 rounded-full text-[11px] font-black shadow-lg border transition cursor-pointer ${
              pointerLocked
                ? "bg-rose-500 text-white border-rose-300"
                : "bg-emerald-500 text-slate-950 border-emerald-300 hover:bg-emerald-400"
            }`}
          >
            {pointerLocked ? "ESC thoát nhìn tự do" : "👁️ Nhìn 360° như người thật"}
          </button>
          <button
            type="button"
            onClick={() => turnHead(0.55)}
            className="px-2 py-1 rounded-full bg-slate-950/85 hover:bg-emerald-600 text-white border border-white/20 text-[10px] font-bold cursor-pointer"
          >
            ↺ Nhìn trái
          </button>
          <button
            type="button"
            onClick={() => turnHead(-0.55)}
            className="px-2 py-1 rounded-full bg-slate-950/85 hover:bg-emerald-600 text-white border border-white/20 text-[10px] font-bold cursor-pointer"
          >
            ↻ Nhìn phải
          </button>
          <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-slate-950/85 backdrop-blur-xs border border-amber-300/60 px-3 py-1 text-[11px] font-extrabold text-amber-200 shadow-lg">
            <Compass
              className="w-3.5 h-3.5 text-emerald-400 animate-spin"
              style={{ animationDuration: "8s" }}
            />
            {nearestLabel}
          </div>
        </div>
        <div className="pointer-events-none rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] text-slate-200 border border-white/10">
          🖱️ <strong>Kéo trái</strong> xoay 360° · <strong>Cuộn chuột</strong> đi tới/lùi · <strong>Kéo phải</strong> dịch ngang · <strong>Bấm bàn/máy</strong> vào khu
        </div>
      </div>

      {/* TOP-RIGHT 9-ZONE TELEPORT WAYPOINTS */}
      <div className="absolute top-3 right-3 flex flex-wrap justify-end gap-1 max-w-[460px]">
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
      <div className="absolute bottom-3 left-3 grid grid-cols-3 gap-1 bg-slate-950/75 p-1.5 rounded-xl border border-white/15 backdrop-blur-xs">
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
    </div>
  );
}
