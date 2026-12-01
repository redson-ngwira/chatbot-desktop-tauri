const HEIGHTS = [180, 160, 210, 150, 190, 170, 200, 160, 185, 175, 205, 165, 195, 155, 188, 178, 198, 162];

export function GridSkeleton() {
  return (
    <div className="libnew-skeleton-grid" aria-hidden="true">
      {HEIGHTS.map((height, index) => (
        <span key={index} style={{ height }} />
      ))}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="libnew-skeleton-list" aria-hidden="true">
      <div className="libnew-skeleton-list-head"><span>Name</span><span>Last activity</span></div>
      {HEIGHTS.slice(0, 14).map((_, index) => (
        <div className="libnew-skeleton-row" key={index}>
          <span className="libnew-skeleton-icon" />
          <span className="libnew-skeleton-bar" />
          <span className="libnew-skeleton-date" />
        </div>
      ))}
    </div>
  );
}
