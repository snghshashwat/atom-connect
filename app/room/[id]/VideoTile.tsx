"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { initialsOf } from "@/lib/format";

export interface TileData {
  participantId: string;
  name: string;
  role: string;
  isYou: boolean;
  micOn: boolean;
  camOn: boolean;
  color: string;
  state?: "connected" | "disconnected" | "left";
  stream: MediaStream | null;
}

export function VideoTile({ tile }: { tile: TileData }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && el.srcObject !== tile.stream) {
      el.srcObject = tile.stream;
    }
  }, [tile.stream]);

  const hasVideo = !!tile.stream?.getVideoTracks().some((t) => t.readyState === "live");
  const showVideo = hasVideo && tile.camOn;

  return (
    <div className="tile" style={{ aspectRatio: "auto", height: "100%", width: "100%" }}>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={tile.isYou}
        style={{ transform: tile.isYou ? "scaleX(-1)" : undefined, opacity: showVideo ? 1 : 0 }}
      />
      {!showVideo && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
          <span className="avatar" style={{ width: 76, height: 76, fontSize: 26, background: tile.color }}>
            {initialsOf(tile.name)}
          </span>
        </div>
      )}

      {tile.state === "disconnected" && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(8,9,15,0.55)" }}>
          <span className="badge"><Icon name="refresh" size={13} className="spin" /> Reconnecting…</span>
        </div>
      )}

      <div className="tile-label">
        {!tile.micOn && <Icon name="micOff" size={13} />}
        <span>{tile.name}{tile.isYou ? " (You)" : ""}</span>
      </div>
    </div>
  );
}
