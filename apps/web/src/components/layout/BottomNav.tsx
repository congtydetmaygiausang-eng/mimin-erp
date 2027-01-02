"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Scissors,
  ClipboardList,
  Boxes,
  Menu,
  Bell,
  Shirt,
  CheckCircle2,
  Palette,
  CalendarDays,
  Package,
  Factory,
  ShoppingBag,
} from "lucide-react";
import { useSession } from "@/components/session-provider";
import { canView, type Module } from "@/lib/permissions";
import type { LucideIcon } from "lucide-react";
import clsx from "clsx";
import { useMemo } from "react";
import { usePermissionRevision } from "@/lib/use-permission-revision";

export function BottomNav({ onMenuClick }: { onMenuClick: () => void }) {
  const pathname = usePathname();
  const { user } = useSession();
  const role = user?.role;
  const permissionRevision = usePermissionRevision();

  // Xử lý link "Công việc" cho công nhân
  const workLink = useMemo(() => {
    if (user?.laCongNhan) {
      const boPhan = user.phongBan?.toLowerCase() || "";
      if (boPhan.includes("cắt") && canView(role, "to-cat")) return { href: "/to-cat-work", label: "Cắt", icon: Scissors };
      if (boPhan.includes("may") && canView(role, "to-may")) return { href: "/to-may-work", label: "May", icon: Shirt };
      if ((boPhan.includes("ủi") || boPhan.includes("gấp xếp") || boPhan.includes("hoàn thiện") || boPhan.includes("đóng gói")) && canView(role, "hoan-thien"))
        return { href: "/to-ht-work", label: "Hoàn thiện", icon: ClipboardList };
      if (boPhan.includes("khuy nút") && canView(role, "to-khuy-nut")) return { href: "/ui-khuy-nut", label: "Khuy nút", icon: CheckCircle2 };
      if ((boPhan.includes("in") || boPhan.includes("thêu")) && canView(role, "to-in-theu")) return { href: "/ui-intd", label: "In/Thêu", icon: Palette };
    }
    return null;
  }, [user, role, permissionRevision]);

  // Lối tắt theo đúng vai trò quản lý (không phải công nhân xưởng) — mỗi vai trò thấy
  // đúng 2 trang mình hay dùng nhất, thay vì "Lệnh cắt"/"Kho Thành Phẩm" chung cho mọi người.
  const roleLinks = useMemo((): Array<{ href: string; label: string; icon: LucideIcon; perm: Module }> => {
    switch (role) {
      case "warehouse":
        return [
          { href: "/kho-vai-tinhmann", label: "Kho Vải", icon: Boxes, perm: "kho-vai" },
          { href: "/kho-thanh-pham", label: "Kho TP", icon: Package, perm: "kho-thanh-pham" },
        ];
      case "qc":
        return [
          { href: "/qc", label: "QC", icon: CheckCircle2, perm: "kiem-tra-chat-luong" },
          { href: "/kho-thanh-pham", label: "Kho TP", icon: Boxes, perm: "kho-thanh-pham" },
        ];
      case "sewing":
        return [
          { href: "/to-may-work", label: "Tổ May", icon: Shirt, perm: "to-may" },
          { href: "/lenh-cat", label: "Lệnh cắt", icon: Scissors, perm: "lenh-cat" },
        ];
      case "finishing":
        return [
          { href: "/to-ht-work", label: "Hoàn thiện", icon: ClipboardList, perm: "hoan-thien" },
          { href: "/lenh-cat", label: "Lệnh cắt", icon: Scissors, perm: "lenh-cat" },
        ];
      case "accountant":
        return [
          { href: "/doi-soat-tien-cong", label: "Đối Soát", icon: ClipboardList, perm: "doi-soat-tien-cong" },
          { href: "/cong-no", label: "Công Nợ", icon: Package, perm: "cong-no-cong-doan" },
        ];
      case "planner":
        return [
          { href: "/ke-hoach-san-xuat", label: "Kế Hoạch", icon: CalendarDays, perm: "ke-hoach-sx" },
          { href: "/lenh-cat", label: "Lệnh cắt", icon: Scissors, perm: "lenh-cat" },
        ];
      case "attendance":
        return [{ href: "/cham-cong", label: "Chấm công", icon: CalendarDays, perm: "cham-cong" }];
      case "cutting":
      case "cutting_staff":
        return [{ href: "/to-cat-work", label: "Cắt", icon: Scissors, perm: "to-cat" }];
      case "printing":
      case "printing_partner":
        return [{ href: "/ui-intd", label: "In/Thêu", icon: Palette, perm: "to-in-theu" }];
      case "sewing_partner":
        return [{ href: "/to-may-work", label: "Tổ May", icon: Shirt, perm: "to-may" }];
      case "buttoning":
      case "buttoning_staff":
        return [{ href: "/ui-khuy-nut", label: "Khuy nút", icon: CheckCircle2, perm: "to-khuy-nut" }];
      case "ironing":
      case "ironing_staff":
        return [{ href: "/ui-ui", label: "Ủi", icon: ClipboardList, perm: "to-ui" }];
      case "packaging":
      case "packaging_staff":
      case "folding_staff":
        return [{ href: "/ui-dong-goi", label: "Đóng gói", icon: Package, perm: "to-dong-goi" }];
      case "supplier":
        return [{ href: "/san-xuat-erp/?tab=flow&step=detmoc", label: "Dệt mộc", icon: Factory, perm: "soi-det-nhuom" }];
      case "accessory_supplier":
        return [{ href: "/phieu-dat-ncc-phu-lieu/", label: "Đặt NCC phụ liệu", icon: ShoppingBag, perm: "dat-ncc-phu-lieu" }];
      case "admin_restricted":
        return [{ href: "/san-xuat-erp?tab=dashboard", label: "Sợi · Dệt · Nhuộm", icon: Factory, perm: "soi-det-nhuom" }];
      default:
        return [
          { href: "/lenh-cat", label: "Lệnh cắt", icon: Scissors, perm: "lenh-cat" },
          { href: "/kho-thanh-pham", label: "Kho", icon: Boxes, perm: "kho-thanh-pham" },
        ];
    }
  }, [role]);

  const navItems: Array<{ href: string; label: string; icon: LucideIcon; perm?: Module }> = [
    ...(workLink ? [workLink] : roleLinks),
    ...(user?.laCongNhan
      ? [{ href: "/cham-cong", label: "Chấm công", icon: CalendarDays, perm: "cham-cong" as Module }]
      : []),
    { href: "/canh-bao", label: "Cảnh báo", icon: Bell, perm: "bao-cao" },
  ];

  // Lọc theo quyền
  const visibleItems = navItems.filter(item => {
    if (!item.perm) return true; // Các item như workLink đã được check quyền ở trên
    return canView(role, item.perm, user);
  }).slice(0, 4); // Chỉ lấy tối đa 4 nút để dành nút thứ 5 cho Menu

  return (
    <div className="md:hidden shrink-0 w-full mt-auto z-20 bg-slate-900/90 backdrop-blur-md border-t border-slate-700/50 pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center justify-around h-16 px-2">
        {visibleItems.map((item, index) => {
          const isActive = pathname?.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={index}
              href={item.href}
              className={clsx(
                "flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors",
                isActive ? "text-cyan-400" : "text-slate-400 hover:text-slate-200"
              )}
            >
              <Icon className={clsx("w-5 h-5", isActive && "scale-110")} />
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
            </Link>
          );
        })}
        
        {/* Nút Menu luôn hiển thị */}
        <button
          onClick={onMenuClick}
          className="flex flex-col items-center justify-center w-full h-full space-y-1 text-slate-400 hover:text-slate-200 transition-colors"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium leading-none">Menu</span>
        </button>
      </div>
    </div>
  );
}
