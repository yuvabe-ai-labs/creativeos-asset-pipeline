"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { canvasAssetRows } from "@/lib/scripts/asset-canvas";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCachedAvatars } from "@/hooks/queries/avatars";
import { useShotPeople } from "@/hooks/use-shot-people";
import { peopleInShot } from "@/lib/avatars/people";
import { avatarSheetId } from "@/lib/video-gen/select-references";
import type { UpstreamNode } from "@/components/nodes/connected-inputs-card";

/**
 * A prompt node's connected inputs as the @-mention box and the reference list show them: the
 * wired inputs, plus each of the script's avatars in this shot (D687) — its front, then its profile
 * sheet (D308). An avatar is wired to the script, not to the prompt node, so it is never in the
 * node's own upstream; on the server it IS one of the prompt node's images (getPromptUpstream adds
 * the same rows in the same order), so a mention resolves to that image and numbering agrees. The
 * rail's connected list keeps using the plain upstream.
 */
export function useMentionUpstream(promptNodeId: string, upstream: UpstreamNode[]): UpstreamNode[] {
  // D436 — an avatar wired straight in (a second character) becomes its front, then its sheet, in
  // its place: the same rows getPromptUpstream gives it, so numbering agrees. Read from the cache
  // the canvas's Avatar node filled, never fetched here.
  const clientId = useClientId();
  const wiredIds = useMemo(
    () => upstream.flatMap((u) => (u.type === "avatar" && u.avatarId ? [u.avatarId] : [])),
    [upstream],
  );
  const wired = useCachedAvatars(clientId, wiredIds);
  const expanded = useMemo(
    () =>
      upstream.flatMap((u): UpstreamNode[] => {
        const avatar = u.type === "avatar" && u.avatarId ? wired.get(u.avatarId) : undefined;
        if (!avatar?.front) return [u];
        const name = avatar.name.trim() || "Avatar";
        const rows: UpstreamNode[] = [{ id: u.id, label: name, type: "avatar", fileUrl: avatar.front.url, fileKind: "image" }];
        if (avatar.sheet && !avatar.sheetStale) {
          rows.push({ id: avatarSheetId(u.id), label: `${name} sheet`, type: "avatar", fileUrl: avatar.sheet.url, fileKind: "image" });
        }
        return rows;
      }),
    [upstream, wired],
  );
  // D450 — a script's Product / Location nodes: wired straight in, in their place; wired into this
  // node's Shot or Multishot, after the node's own inputs. getPromptUpstream adds the same rows,
  // with the same ids, in the same order, so a mention resolves to the same picture.
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const assets = useMemo(() => canvasAssetRows(promptNodeId, nodes, edges), [promptNodeId, nodes, edges]);
  const withAssets = useMemo(() => {
    const rows = expanded.flatMap((u): UpstreamNode[] => assets.direct.get(u.id) ?? [u]);
    const seen = new Set(rows.map((r) => r.id));
    return [...rows, ...assets.viaShot.filter((r) => !seen.has(r.id) && !!seen.add(r.id))];
  }, [expanded, assets]);
  // D687 — every person in the shot, lead first, in the order withPeopleRows adds them.
  const { people } = useShotPeople(promptNodeId);
  const personRows = useMemo(() => peopleInShot(people).flatMap((p) => {
    if (!p.avatar.front) return [];
    const name = p.avatar.name.trim() || "Avatar";
    const rows: UpstreamNode[] = [{ id: p.avatarNodeId, label: name, type: "avatar", fileUrl: p.avatar.front.url, fileKind: "image" }];
    if (p.avatar.sheet && !p.avatar.sheetStale) {
      rows.push({ id: avatarSheetId(p.avatarNodeId), label: `${name} sheet`, type: "avatar", fileUrl: p.avatar.sheet.url, fileKind: "image" });
    }
    return [{ avatarNodeId: p.avatarNodeId, rows }];
  }), [people]);

  return useMemo(() => {
    // A person already wired in is in their place; D453 — storyboard panels last, after the people
    // (getPromptUpstream's order).
    const wiredIds = new Set(withAssets.map((r) => r.id));
    const rows = [...withAssets, ...personRows.filter((p) => !wiredIds.has(p.avatarNodeId)).flatMap((p) => p.rows)];
    const seen = new Set(rows.map((r) => r.id));
    return [...rows, ...assets.panels.filter((p) => !seen.has(p.id))];
  }, [withAssets, assets, personRows]);
}
