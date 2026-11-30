import { useState } from "preact/hooks";
import { initials } from "./identity";
import { headshotUrl } from "./headshot";
import { usePhotos } from "./photos";
import { teamColor } from "./teams";

const PX = { sm: 28, md: 40, lg: 72 } as const;

/**
 * A player's picture, or initials on a team colour.
 * Order: an editor's uploaded photo, then the NBA's public headshot for the player id (the browser loads it straight from
 * cdn.nba.com: nothing is copied, proxied or stored here), then initials. The initials are always drawn under a headshot and show until it has loaded; a headshot that fails to load becomes initials.
 */
export function Avatar(props: { name: string; team?: string | null; playerId?: number | null; size?: "sm" | "md" | "lg"; src?: string | null; remote?: boolean }) {
  const photos = usePhotos();
  const [failed, setFailed] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<number | null>(null);
  const id = props.playerId ?? null;
  const uploaded = props.src ?? (id !== null ? (photos[id.toString()] ?? null) : null);
  // The team's colour is on the edge of the photo (team colours appear only here and on the team chip).
  const edge = props.team ? { "--av": teamColor(props.team) } : undefined;
  const size = props.size ?? "md";
  const px = PX[size];
  if (uploaded) return <img class={`avatar headshot ${size}`} style={edge} src={uploaded} alt="" width={px} height={px} />;
  const remote = props.remote === true && id !== null && failed !== id ? headshotUrl(id) : null;
  const bg = props.team ? teamColor(props.team) : "var(--surface-3)";
  const initialsBox = (
    <span class={`avatar initials ${size}${props.team ? " team" : ""}`} style={{ "--av": bg }} role={remote ? undefined : "img"} aria-label={remote ? undefined : props.name} aria-hidden={remote ? "true" : undefined}>
      {initials(props.name)}
    </span>
  );
  if (remote)
    // The initials are always drawn underneath; the photo sits on top and hides them only once it has really loaded. So a photo
    // that is slow, blocked, offline or not yet fetched (a full-page capture does not scroll) never leaves an empty box.
    return (
      <span class={`avatar-stack ${size}${loaded === id ? " loaded" : ""}`} style={edge}>
        {initialsBox}
        <img
          class={`avatar headshot ${size}`}
          src={remote}
          alt={props.name}
          style={edge}
          width={px}
          height={px}
          decoding="async"
          referrerpolicy="no-referrer"
          onLoad={() => {
            setLoaded(id);
          }}
          onError={() => {
            setFailed(id);
          }}
        />
      </span>
    );
  return initialsBox;
}
