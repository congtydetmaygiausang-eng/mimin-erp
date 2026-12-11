import { useEffect } from "react";
import { showOAWidget } from "zmp-sdk";

export default function FollowOAWidget() {
  useEffect(() => {
    showOAWidget({
      id: "oaWidget",
      guidingText: "Quan tâm Zalo OA POLOMIMIN để nhận báo giá sỉ mới nhất",
      color: "#F7F7F8",
    });
  }, []);

  return <div id="oaWidget" />;
}
