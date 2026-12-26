"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Compass, Navigation } from "lucide-react";

interface StationWaypoint {
  id: string;
  label: string;
  x: number;
  z: number;
  lookX: number;
  lookZ: number;
  agentLabel: string;
}

const WAYPOINTS: StationWaypoint[] = [
  {
    id: "khuy-nut",
    label: "3 Máy Khuy Nút",
    x: -0.6,
    z: 6.2,
    lookX: -4.2,
    lookZ: 4.5,
    agentLabel: "QL: Minh",
  },
  {
    id: "chuan-bi-ui",
    label: "Chuẩn bị trước ủi",
    x: -0.6,
    z: 2.2,
    lookX: -5.2,
    lookZ: 1.5,
    agentLabel: "QL: Minh",
  },
  {
    id: "ban-ui-hoi",
    label: "Dãy Bàn Ủi Hơi",
    x: -0.6,
    z: -2.2,
    lookX: -5.2,
    lookZ: -3.0,
    agentLabel: "QL: Minh",
  },
  {
    id: "ke-sau-ui",
    label: "Kệ Hàng Sau Ủi",
    x: -0.4,
    z: -6.5,
    lookX: -4.2,
    lookZ: -6.8,
    agentLabel: "QL: Lan",
  },
  {
    id: "giao-hang-gia-cong",
    label: "Giao Hàng Gia Công",
    x: 0.6,
    z: 1.0,
    lookX: 5.2,
    lookZ: -0.5,
    agentLabel: "QL: Hà",
  },
];

function makeSignTexture(
  title: string,
  subtitle: string,
  bg = "#ffffff",
  accent = "#0A4F3C"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 32);
  ctx.fillRect(0, canvas.height - 16, canvas.width, 16);
  ctx.fillStyle = "#0f172a";
  ctx.font = "900 58px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, canvas.width / 2, 128);
  ctx.fillStyle = "#334155";
  ctx.font = "700 34px sans-serif";
  ctx.fillText(subtitle, canvas.width / 2, 192);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeBadgeSprite(text: string, bg = "#064e3b", border = "#facc15"): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(12, 16, 488, 96, 48);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 36px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 0.58, 1);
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
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.position.set(0, 1.56, 0);

  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.48, 8), shirtMat);
  leftArm.position.set(-0.29, 1.05, 0.12);
  leftArm.rotation.x = -Math.PI / 3;
  leftArm.name = "armL";
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.48, 8), shirtMat);
  rightArm.position.set(0.29, 1.05, 0.12);
  rightArm.rotation.x = -Math.PI / 3;
  rightArm.name = "armR";

  const badge = makeBadgeSprite(label, "rgba(2, 44, 34, 0.9)", "#34d399");
  badge.position.set(0, 2.08, 0);
  badge.scale.set(1.75, 0.44, 1);

  g.add(leftLeg, rightLeg, torso, head, hair, leftArm, rightArm, badge);
  return g;
}

export function FactoryWalkthrough3DGame({
  activeStationId,
  onSelectStation,
  onBackToMap,
}: {
  activeStationId: string;
  onSelectStation: (stationId: string) => void;
  onBackToMap?: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const targetPosRef = useRef<{ x: number; z: number; yaw: number } | null>(null);
  const camStateRef = useRef({ x: 0, z: 9.2, yaw: 0, pitch: -0.06, targetYaw: 0, targetPitch: -0.06 });
  const [nearestLabel, setNearestLabel] = useState<string>("Lối đi trung tâm xưởng");

  const teleportTo = (wp: StationWaypoint) => {
    const dx = wp.lookX - wp.x;
    const dz = wp.lookZ - wp.z;
    const yaw = Math.atan2(-dx, -dz);
    targetPosRef.current = { x: wp.x, z: wp.z, yaw };
    onSelectStation(wp.id);
    setNearestLabel(wp.label);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbeafe);
    scene.fog = new THREE.Fog(0xcbd5e1, 20, 42);

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      80
    );
    camera.position.set(0, 1.65, 9.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Lighting — sáng chuẩn xưởng may LED
    const hemi = new THREE.HemisphereLight(0xffffff, 0x166534, 1.15);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(6, 12, 8);
    dir.castShadow = true;
    scene.add(dir);

    // 1. SÀN EPOXY XANH LÁ + VẠCH VÀNG AN TOÀN
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1c9450, roughness: 0.35, metalness: 0.08 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 24), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const lineL = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 21), yellowMat);
    lineL.rotation.x = -Math.PI / 2;
    lineL.position.set(-2.2, 0.01, 0);
    const lineR = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 21), yellowMat);
    lineR.rotation.x = -Math.PI / 2;
    lineR.position.set(2.4, 0.01, 0);
    scene.add(lineL, lineR);

    // 2. TƯỜNG & MÁI TÔN KHUNG THÉP + ĐÈN LED
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 });
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 24), wallMat);
    leftWall.position.set(-8.8, 3.1, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 24), wallMat);
    rightWall.position.set(8.8, 3.1, 0);
    const roof = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 24),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, side: THREE.DoubleSide })
    );
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 6.2;
    scene.add(leftWall, rightWall, roof);

    // Khung kèo thép & dãy đèn LED tuýp sáng
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
    for (let z = -9; z <= 9; z += 4.5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.22, 0.22), beamMat);
      beam.position.set(0, 5.8, z);
      scene.add(beam);
      for (const lx of [-4.5, 0, 4.5]) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 2.4), ledMat);
        led.position.set(lx, 5.62, z);
        scene.add(led);
      }
    }

    // Cổng xưởng mở phía trước (ánh sáng tự nhiên + cây xanh ngoài sân)
    const gateFrameL = new THREE.Mesh(new THREE.BoxGeometry(5.5, 6.2, 0.35), wallMat);
    gateFrameL.position.set(-6.05, 3.1, -11.8);
    const gateFrameR = new THREE.Mesh(new THREE.BoxGeometry(5.5, 6.2, 0.35), wallMat);
    gateFrameR.position.set(6.05, 3.1, -11.8);
    const gateTop = new THREE.Mesh(new THREE.BoxGeometry(7.0, 1.8, 0.35), wallMat);
    gateTop.position.set(0, 5.3, -11.8);
    scene.add(gateFrameL, gateFrameR, gateTop);

    // 3. BIỂN HIỆU CHÍNH HÃNG TRÊN TƯỜNG (GIỐNG VIDEO THỰC TẾ)
    const bannerUiLeft = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.55),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("POLOMIMIN · CHUẨN BỊ TRƯỚC KHI ỦI", "1. Phân loại hàng · 2. Kiểm tra SP · 3. Chuẩn bị thiết bị"),
      })
    );
    bannerUiLeft.position.set(-8.6, 4.2, 1.5);
    bannerUiLeft.rotation.y = Math.PI / 2;
    scene.add(bannerUiLeft);

    const bannerThaoTacUi = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.55),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("POLOMIMIN · THAO TÁC ỦI", "1. Ủi cổ & nẹp · 2. Ủi tay áo · 3. Ủi thân áo"),
      })
    );
    bannerThaoTacUi.position.set(-8.6, 4.2, -5.8);
    bannerThaoTacUi.rotation.y = Math.PI / 2;
    scene.add(bannerThaoTacUi);

    const bannerRight = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 1.55),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("MAN PJ   |   KHU VỰC GIAO HÀNG GIA CÔNG   |   POLOMIMIN", "Quản lý vận hành: AI Hà · Đối soát phiếu & công nợ"),
      })
    );
    bannerRight.position.set(8.6, 4.2, 0);
    bannerRight.rotation.y = -Math.PI / 2;
    scene.add(bannerRight);

    const clickableMeshes: Array<{ mesh: THREE.Object3D; stationId: string }> = [];
    const animatedWorkers: THREE.Group[] = [];
    const beacons: THREE.Sprite[] = [];

    const tableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const legMetalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.5 });

    // TRẠM 1: DÃY 3 MÁY KHUY NÚT (Bên trái gần lối vào)
    const machineMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.25, roughness: 0.4 });
    for (let i = 0; i < 3; i++) {
      const z = 7.0 - i * 1.9;
      const tbl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 1.5), tableMat);
      tbl.position.set(-3.4, 0.85, z);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.82, 1.2), legMetalMat);
      base.position.set(-3.4, 0.41, z);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.38, 0.65), machineMat);
      head.position.set(-3.4, 1.08, z);
      scene.add(tbl, base, head);
      clickableMeshes.push({ mesh: tbl, stationId: "khuy-nut" });
    }
    const wKhuy1 = createWorkerMesh(0xffffff, 0x1e293b, "@khuynut_01 · Khuy nút");
    wKhuy1.position.set(-4.3, 0, 6.2);
    wKhuy1.rotation.y = Math.PI / 2;
    scene.add(wKhuy1);
    animatedWorkers.push(wKhuy1);

    const b1 = makeBadgeSprite("🤖 QL: Minh · 3 Máy Khuy Nút", "#064e3b", "#facc15");
    b1.position.set(-3.4, 2.65, 5.2);
    scene.add(b1);
    beacons.push(b1);

    // TRẠM 2: BÀN CHUẨN BỊ TRƯỚC KHI ỦI
    const prepTbl = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 2.2), tableMat);
    prepTbl.position.set(-5.6, 0.88, 1.6);
    const prepBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.84, 1.9), legMetalMat);
    prepBase.position.set(-5.6, 0.42, 1.6);
    scene.add(prepTbl, prepBase);
    clickableMeshes.push({ mesh: prepTbl, stationId: "chuan-bi-ui" });

    const wPrep = createWorkerMesh(0xffffff, 0x334155, "@phanloai_ui · Phân loại");
    wPrep.position.set(-4.3, 0, 1.6);
    wPrep.rotation.y = -Math.PI / 2;
    scene.add(wPrep);
    animatedWorkers.push(wPrep);

    // TRẠM 3: 3 BÀN ỦI HƠI CÔNG NGHIỆP (Sát tường trái)
    const boilerMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.3 });
    for (let i = 0; i < 3; i++) {
      const z = -1.2 - i * 2.3;
      const ironTbl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.7), tableMat);
      ironTbl.position.set(-6.4, 0.9, z);
      const ironLeg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.86, 1.4), legMetalMat);
      ironLeg.position.set(-6.4, 0.43, z);
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.9, 12), boilerMat);
      boiler.position.set(-7.5, 0.45, z);
      scene.add(ironTbl, ironLeg, boiler);
      clickableMeshes.push({ mesh: ironTbl, stationId: "ban-ui-hoi" });

      if (i < 2) {
        const wIron = createWorkerMesh(0xffffff, 0x0f172a, `@to_ui_0${i + 1} · Thợ Ủi`);
        wIron.position.set(-5.3, 0, z);
        wIron.rotation.y = -Math.PI / 2;
        scene.add(wIron);
        animatedWorkers.push(wIron);
      }
    }
    const bUi = makeBadgeSprite("🤖 QL: Minh · Dãy Bàn Ủi Hơi", "#064e3b", "#facc15");
    bUi.position.set(-6.2, 2.75, -3.5);
    scene.add(bUi);
    beacons.push(bUi);

    // TRẠM 4: KỆ HÀNG SAU ỦI (XẾP CHỒNG ÁO POLO ĐỦ MÀU)
    const poloColors = [0xd6d3d1, 0x1e3a8a, 0x3f6212, 0x111827, 0xf8fafc];
    for (let i = 0; i < 5; i++) {
      const z = -4.2 - i * 1.1;
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.25, 0.95), tableMat);
      rack.position.set(-3.3, 0.62, z);
      const stack = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.45, 0.78),
        new THREE.MeshStandardMaterial({ color: poloColors[i], roughness: 0.85 })
      );
      stack.position.set(-3.3, 1.48, z);
      scene.add(rack, stack);
      clickableMeshes.push({ mesh: rack, stationId: "ke-sau-ui" });
    }
    const bKe = makeBadgeSprite("🤖 QL: Lan · Kệ Hàng Sau Ủi", "#0f766e", "#34d399");
    bKe.position.set(-3.3, 2.55, -6.4);
    scene.add(bKe);
    beacons.push(bKe);

    // TRẠM 5: KHU GIAO HÀNG GIA CÔNG (BÊN PHẢI — BAO HÀNG MAN PJ & POLOMIMIN)
    const sackMat1 = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.92 });
    const sackMat2 = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.92 });
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 7; i++) {
        const sack = new THREE.Mesh(
          new THREE.SphereGeometry(0.58, 12, 10),
          i % 2 === 0 ? sackMat1 : sackMat2
        );
        sack.scale.set(1.0, 1.35, 1.0);
        sack.position.set(4.1 + row * 1.45, 0.65, 5.2 - i * 1.75);
        scene.add(sack);
        clickableMeshes.push({ mesh: sack, stationId: "giao-hang-gia-cong" });
      }
    }
    // Kệ phân loại gia công sát tường phải
    for (let i = 0; i < 3; i++) {
      const gcRack = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 2.8), tableMat);
      gcRack.position.set(7.6, 1.1, 3.2 - i * 3.4);
      scene.add(gcRack);
      clickableMeshes.push({ mesh: gcRack, stationId: "giao-hang-gia-cong" });
    }
    const wGc = createWorkerMesh(0x10b981, 0x0f172a, "@giaonhan_gc · Giao nhận");
    wGc.position.set(3.2, 0, 0.8);
    wGc.rotation.y = Math.PI / 2;
    scene.add(wGc);
    animatedWorkers.push(wGc);

    const bGc = makeBadgeSprite("🤖 QL: Hà · Giao Hàng Gia Công", "#78350f", "#facc15");
    bGc.position.set(5.2, 2.75, 0.2);
    scene.add(bGc);
    beacons.push(bGc);

    // MOUSE DRAG TO LOOK 360° + WHEEL TO WALK + RIGHT-DRAG TO STRAFE + CLICK TO INSPECT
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
      const step = -Math.sign(e.deltaY) * 1.15;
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
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      targetPosRef.current = null;
      const cs = camStateRef.current;
      if (dragButton === 2 || e.shiftKey) {
        // Chuột phải / Shift + kéo: di chuyển ngang/dọc mượt
        const rightX = Math.cos(cs.yaw);
        const rightZ = -Math.sin(cs.yaw);
        const fwdX = -Math.sin(cs.yaw);
        const fwdZ = -Math.cos(cs.yaw);
        cs.x -= rightX * dx * 0.02 + fwdX * dy * 0.02;
        cs.z -= rightZ * dx * 0.02 + fwdZ * dy * 0.02;
      } else {
        // Chuột trái + kéo: xoay đầu 360° siêu mượt
        cs.targetYaw -= dx * 0.0045;
        cs.targetPitch = Math.max(
          -0.6,
          Math.min(0.5, cs.targetPitch - dy * 0.0035)
        );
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
            const wp = WAYPOINTS.find((w) => w.id === found.stationId);
            if (wp) teleportTo(wp);
            else onSelectStation(found.stationId);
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

    // GAME LOOP 60FPS
    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      const cs = camStateRef.current;
      const speed = 5.2 * dt;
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
        if (Math.hypot(tp.x - cs.x, tp.z - cs.z) < 0.06 && Math.abs(diff) < 0.03) {
          targetPosRef.current = null;
        }
      }

      // Damping mượt cho góc xoay chuột
      cs.yaw += (cs.targetYaw - cs.yaw) * 0.22;
      cs.pitch += (cs.targetPitch - cs.pitch) * 0.22;

      // Giới hạn di chuyển an toàn trong xưởng
      cs.x = Math.max(-7.4, Math.min(7.4, cs.x));
      cs.z = Math.max(-10.2, Math.min(10.2, cs.z));

      camera.position.set(cs.x, 1.65, cs.z);
      camera.rotation.order = "YXZ";
      camera.rotation.y = cs.yaw;
      camera.rotation.x = cs.pitch;

      // Hoạt ảnh công nhân đang thao tác + beacon AI bay nhẹ
      animatedWorkers.forEach((w, idx) => {
        const armL = w.getObjectByName("armL");
        const armR = w.getObjectByName("armR");
        if (armL && armR) {
          armL.rotation.x = -Math.PI / 3 + Math.sin(t * 3.5 + idx) * 0.18;
          armR.rotation.x = -Math.PI / 3 + Math.cos(t * 3.5 + idx) * 0.18;
        }
      });
      beacons.forEach((b, idx) => {
        b.position.y = 2.65 + Math.sin(t * 2.2 + idx) * 0.1;
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, [onSelectStation]);

  const holdMove = (code: string, pressed: boolean) => {
    keysRef.current[code] = pressed;
  };

  return (
    <div className="relative w-full h-[560px] lg:h-[680px] rounded-xl overflow-hidden border border-emerald-400/40 bg-slate-950 select-none">
      {/* 3D WEBGL GAME CANVAS */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* TOP-LEFT GAME HUD */}
      <div className="absolute top-3 left-3 flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          {onBackToMap && (
            <button
              type="button"
              onClick={onBackToMap}
              className="px-2.5 py-1 rounded-full bg-white text-slate-950 hover:bg-amber-300 text-[11px] font-black shadow-lg transition cursor-pointer"
            >
              ← Bản đồ 1.000m²
            </button>
          )}
          <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-slate-950/85 backdrop-blur-xs border border-amber-300/60 px-3 py-1 text-[11px] font-extrabold text-amber-200 shadow-lg">
            <Compass className="w-3.5 h-3.5 text-emerald-400 animate-spin" style={{ animationDuration: "8s" }} />
            ĐI BỘ 3D · {nearestLabel}
          </div>
        </div>
        <div className="pointer-events-none rounded-lg bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-200 border border-white/10">
          🖱️ <strong>Kéo trái</strong> xoay 360° · <strong>Cuộn chuột</strong> tiến/lùi · <strong>Kéo phải</strong> dịch ngang · <strong>Bấm bàn/kệ</strong> đi tới trạm
        </div>
      </div>

      {/* TOP-RIGHT TELEPORT WAYPOINTS */}
      <div className="absolute top-3 right-3 flex flex-wrap justify-end gap-1 max-w-[360px]">
        {WAYPOINTS.map((wp) => {
          const active = activeStationId === wp.id;
          return (
            <button
              key={wp.id}
              type="button"
              onClick={() => teleportTo(wp)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 ${
                active
                  ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                  : "bg-slate-950/80 hover:bg-emerald-600/80 text-white border-white/20"
              }`}
            >
              <Navigation className="w-2.5 h-2.5" />
              {wp.label}
            </button>
          );
        })}
      </div>

      {/* BOTTOM-LEFT ON-SCREEN GAME D-PAD */}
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
