// API: Thuc thi action sau khi user confirm (HITL step 2)
// 2026-08-05 - Mavis
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit-log";
import { canCreate, canEdit, canDelete, type Role, type Module } from "@/lib/permissions";
import { requireAuth } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

// POST /api/agent/execute
// Body: { action: 'createLenhCat' | 'updateCongDoan' | 'deletePhieu' | 'approvePhieu', payload: {...} }
// LƯU Ý BẢO MẬT: các tool AI (lib/ai-tools.ts) để model tự điền "role" trong
// tham số gọi tool - giá trị đó CHỈ dùng để hiện lời nhắc sớm trong chat, KHÔNG
// được tin ở đây. Trước đây route này lấy thẳng "role" từ body.user do CLIENT
// tự gửi lên - ai gọi endpoint này trực tiếp (không qua UI) đều tự xưng role
// bất kỳ, kể cả "admin", để tạo/sửa/xoá dữ liệu. Giờ role dùng để check quyền
// LUÔN lấy từ access token Supabase Auth thật đã xác minh.
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chua cau hinh" }, { status: 500 });
  }

  try {
    const body = await req.json();
    const { action, payload } = body;

    if (!action || !payload) {
      return NextResponse.json({ error: "Thieu action/payload" }, { status: 400 });
    }

    const role = auth.caller.role as Role;
    const logUser = { id: auth.caller.id, email: auth.caller.email, name: auth.caller.email, role, title: role, source: "supabase" as const };

    // Re-check permission
    const modMap: Record<string, Module> = {
      "createLenhCat": "lenh-cat",
      "updateCongDoan": "lenh-cat",
      "deletePhieu": "lenh-cat", // default, override by loaiPhieu
      "approvePhieu": "lenh-cat",
      "suaLenhCat": "lenh-cat",
      "nhapKho": "lenh-cat",
      "xuatKho": "lenh-cat",
      "themSanPham": "lenh-cat",
    };

    let moduleCheck: Module = modMap[action] || "lenh-cat";
    if (action === "deletePhieu" || action === "approvePhieu") {
      const subModMap: Record<string, Module> = {
        "lenh-cat": "lenh-cat",
        "phan-cong": "lenh-cat",
        "khach-hang": "khach-hang",
        "nha-cung-cap": "nha-cung-cap",
        "bang-luong": "bang-luong",
        "cong-no": "cong-no-cong-doan",
      };
      if (payload.loaiPhieu && subModMap[payload.loaiPhieu]) {
        moduleCheck = subModMap[payload.loaiPhieu];
      }
    }

    // Check action type (kèm email để siết 3 phân hệ thu-chi/bang-luong/khach-hang)
    const callerUser = { email: auth.caller.email };
    let hasPerm = false;
    if (action === "createLenhCat" || action === "nhapKho" || action === "xuatKho" || action === "themSanPham") hasPerm = canCreate(role, moduleCheck, callerUser);
    else if (action === "updateCongDoan" || action === "approvePhieu" || action === "suaLenhCat") hasPerm = canEdit(role, moduleCheck, callerUser);
    else if (action === "deletePhieu") hasPerm = canDelete(role, moduleCheck, callerUser);

    if (!hasPerm) {
      return NextResponse.json(
        { error: `Role "${role}" KHONG co quyen ${action} trong module "${moduleCheck}"` },
        { status: 403 }
      );
    }

    // Thuc thi action
    let result: any;
    switch (action) {
      case "createLenhCat": {
        const lenhId = `LC-${Date.now()}`;
        const { data, error } = await supabaseAdmin.from("lenh_cat").insert({
          id: lenhId,
          khach_hang: payload.maKH,
          ten_sp: payload.tenSP,
          tong_sl: payload.tongSL,
          han_hoan_thanh: payload.hanHoanThanh,
          ghi_chu: payload.ghiChu || "",
          trang_thai: "Moi",
          loai_lenh: "Cat vai",
          ngay_tao: new Date().toISOString(),
          nguoi_tao: auth.caller.email,
        }).select().single();

        if (error) throw new Error(error.message);
        result = { id: lenhId, ...data };
        logAudit({ user: logUser, action: "create", module: "ai-agent", description: `AI tao lenh cat ${lenhId}: ${payload.tenSP}`, success: true });
        break;
      }

      case "updateCongDoan": {
        const { data, error } = await supabaseAdmin
          .from("phan_cong")
          .update({
            trang_thai: payload.trangThai,
            ghi_chu: payload.ghiChu || "",
            updated_at: new Date().toISOString(),
          })
          .eq("id", payload.phanCongId)
          .select()
          .single();

        if (error) throw new Error(error.message);
        result = data;
        logAudit({ user: logUser, action: "update", module: "ai-agent", description: `AI cap nhat cong doan ${payload.phanCongId} -> ${payload.trangThai}`, success: true });
        break;
      }

      case "deletePhieu": {
        const tableMap: Record<string, string> = {
          "lenh-cat": "lenh_cat",
          "phan-cong": "phan_cong",
          "khach-hang": "khach_hang",
          "nha-cung-cap": "nha_cung_cap",
        };
        const table = tableMap[payload.loaiPhieu];
        if (!table) throw new Error("Loai phieu khong hop le");

        const { error } = await supabaseAdmin.from(table).delete().eq("id", payload.phieuId);
        if (error) throw new Error(error.message);
        result = { deleted: true, id: payload.phieuId, loai: payload.loaiPhieu };
        logAudit({
          user: logUser,
          action: "delete",
          module: "ai-agent",
          description: `AI xoa ${payload.loaiPhieu} ${payload.phieuId}. Ly do: ${payload.lyDo}`,
          success: true,
        });
        break;
      }

      case "nhapKho": {
        const gdId = `GD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const { error: gdErr } = await supabaseAdmin.from("giao_dich_kho").insert({
          id: gdId,
          ngay: new Date().toISOString(),
          loai: "NHAP",
          loai_kho: payload.loaiKho,
          ma_vt: payload.maVT,
          ten_vt: payload.tenVT,
          so_luong: payload.soLuong,
          don_vi: payload.donVi,
          don_gia: payload.donGia || 0,
          thanh_tien: payload.thanhTien || 0,
          nguoi_thuc_hien: auth.caller.email,
          ghi_chu: payload.ghiChu || "",
        });
        if (gdErr) throw new Error(gdErr.message);

        // Cập nhật tồn kho
        const { data: existing } = await supabaseAdmin.from("kho").select("ton_kho").eq("sku", payload.maVT).maybeSingle();
        if (existing) {
          await supabaseAdmin.from("kho").update({ ton_kho: (existing.ton_kho || 0) + payload.soLuong }).eq("sku", payload.maVT);
        } else {
          await supabaseAdmin.from("kho").insert({ sku: payload.maVT, ten_vt: payload.tenVT, dvt: payload.donVi, ton_kho: payload.soLuong, loai: payload.loaiKho });
        }

        result = { id: gdId, loai: "NHAP", maVT: payload.maVT, soLuong: payload.soLuong };
        logAudit({ user: logUser, action: "create", module: "ai-agent", description: `AI nhap kho ${payload.soLuong} ${payload.donVi} ${payload.maVT}`, success: true });
        break;
      }

      case "xuatKho": {
        // Kiểm tra tồn kho đủ không
        const { data: khoRow } = await supabaseAdmin.from("kho").select("ton_kho").eq("sku", payload.maVT).maybeSingle();
        const tonHienTai = khoRow?.ton_kho || 0;
        if (tonHienTai < payload.soLuong) {
          return NextResponse.json({ error: `Tồn kho không đủ: hiện còn ${tonHienTai} ${payload.donVi}, yêu cầu xuất ${payload.soLuong}` }, { status: 400 });
        }

        const gdIdX = `GD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const { error: gdErrX } = await supabaseAdmin.from("giao_dich_kho").insert({
          id: gdIdX,
          ngay: new Date().toISOString(),
          loai: "XUAT",
          loai_kho: payload.loaiKho,
          ma_vt: payload.maVT,
          ten_vt: payload.tenVT,
          so_luong: payload.soLuong,
          don_vi: payload.donVi,
          don_gia: payload.donGia || 0,
          thanh_tien: payload.thanhTien || 0,
          nguoi_thuc_hien: auth.caller.email,
          ghi_chu: payload.ghiChu || "",
        });
        if (gdErrX) throw new Error(gdErrX.message);

        await supabaseAdmin.from("kho").update({ ton_kho: tonHienTai - payload.soLuong }).eq("sku", payload.maVT);

        result = { id: gdIdX, loai: "XUAT", maVT: payload.maVT, soLuong: payload.soLuong };
        logAudit({ user: logUser, action: "create", module: "ai-agent", description: `AI xuat kho ${payload.soLuong} ${payload.donVi} ${payload.maVT}`, success: true });
        break;
      }

      case "themSanPham": {
        const { data: spData, error: spErr } = await supabaseAdmin.from("san_pham").insert({
          ma_sp: payload.maSP,
          ten_sp: payload.tenSP,
          loai_sp: payload.loaiSP,
          ghi_chu: payload.ghiChu || "",
          nguoi_tao: auth.caller.email,
          ngay_tao: new Date().toISOString(),
        }).select().single();
        if (spErr) throw new Error(spErr.message);
        result = spData;
        logAudit({ user: logUser, action: "create", module: "ai-agent", description: `AI them san pham ${payload.maSP}: ${payload.tenSP}`, success: true });
        break;
      }

      case "suaLenhCat": {
        const updateFields: Record<string, any> = {};
        if (payload.tenSP !== undefined) updateFields.ten_sp = payload.tenSP;
        if (payload.tongSL !== undefined) updateFields.tong_sl = payload.tongSL;
        if (payload.hanHoanThanh !== undefined) updateFields.han_hoan_thanh = payload.hanHoanThanh;
        if (payload.trangThai !== undefined) updateFields.trang_thai = payload.trangThai;
        if (payload.ghiChu !== undefined) updateFields.ghi_chu = payload.ghiChu;
        if (Object.keys(updateFields).length === 0) {
          return NextResponse.json({ error: "Không có trường nào cần cập nhật" }, { status: 400 });
        }

        const { data: lcData, error: lcErr } = await supabaseAdmin
          .from("lenh_cat")
          .update(updateFields)
          .eq("id", payload.lenhCatId)
          .select()
          .single();
        if (lcErr) throw new Error(lcErr.message);
        result = lcData;
        logAudit({ user: logUser, action: "update", module: "ai-agent", description: `AI sua lenh cat ${payload.lenhCatId}`, success: true });
        break;
      }

      case "approvePhieu": {
        // Chưa triển khai workflow duyệt phan_cong/lenh_cat thật (cần xác định
        // rõ bảng nào lưu trạng thái duyệt cho từng loaiPhieu trước khi làm).
        // Trước đây trả về "approved: true" + ghi audit log "đã duyệt" dù
        // KHÔNG đổi gì trong Supabase - người xem audit log tưởng đã duyệt
        // thật. Giờ trả lỗi rõ ràng thay vì giả vờ thành công.
        logAudit({
          user: logUser,
          action: payload.hanhDong === "duyet" ? "approve" : "reject",
          module: "ai-agent",
          description: `AI thử ${payload.hanhDong} ${payload.loaiPhieu} ${payload.phieuId} nhưng tính năng chưa triển khai`,
          success: false,
          errorMessage: "approvePhieu chưa triển khai",
        });
        return NextResponse.json(
          { error: `Tính năng duyệt/từ chối phiếu qua AI chưa được triển khai cho loại "${payload.loaiPhieu}". Vui lòng duyệt trực tiếp trên màn hình nghiệp vụ tương ứng.` },
          { status: 501 }
        );
      }

      default:
        return NextResponse.json({ error: `Action khong ho tro: ${action}` }, { status: 400 });
    }

    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
