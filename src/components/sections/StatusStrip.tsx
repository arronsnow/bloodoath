import { useContent } from "../../lib/content";

export default function StatusStrip() {
  const { site } = useContent();
  return (
    <div className="strip">
      <div className="wrap">
        <div className="item">
          <div className="k">Faction</div>
          <div className="v">{site.faction}</div>
        </div>
        <div className="item">
          <div className="k">Realm</div>
          <div className="v">{site.realm}</div>
        </div>
        <div className="item">
          <div className="k">Members signed</div>
          <div className="v">{site.membersSigned}</div>
        </div>
        <div className="item">
          <div className="k">Recruiting</div>
          <div className={site.recruitingOpen ? "v live" : "v"}>{site.recruitingOpen ? "Open" : "Closed"}</div>
        </div>
      </div>
    </div>
  );
}
