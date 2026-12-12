"use client";

import React, { useRef, useState } from "react";

interface DropImageZoneProps {
  children: React.ReactNode;
  onFiles: (files: FileList) => void;
  disabled?: boolean;
  className?: string;
  dropLabel?: string;
}

/**
 * Vùng bọc hỗ trợ kéo thả tệp hình ảnh (Drag & Drop) dùng chung toàn hệ thống.
 * Dùng dragCounter để tránh nhấp nháy khi con trỏ đi qua phần tử con bên trong.
 */
export function DropImageZone({
  children,
  onFiles,
  disabled = false,
  className = "",
  dropLabel = "Thả ảnh vào đây",
}: DropImageZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  const handleDragEnter = (e: React.DragEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current += 1;
    if (e.dataTransfer?.types?.includes("Files")) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging && e.dataTransfer?.types?.includes("Files")) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = Math.max(0, dragCounter.current - 1);
    if (dragCounter.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      onFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative transition ${
        isDragging ? "ring-2 ring-emerald-500 ring-offset-1 rounded-xl" : ""
      } ${className}`}
    >
      {children}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/85 text-emerald-800 dark:text-emerald-200 text-xs font-extrabold backdrop-blur-[1px]">
          {dropLabel}
        </div>
      )}
    </div>
  );
}
