import { useState } from "react";
import { STATUS_LABEL, type Role } from "../../types/guild";
import { useContent } from "../../lib/content";

export default function Recruiting() {
  const { recruiting, classes } = useContent();
  const [role, setRole] = useState<Role | "All">("All");

  return (
    <section id="recruiting">
      <div className="wrap">
        <div className="sec-head">
          <h2>{recruiting.heading}</h2>
        </div>
        <div className="filters" role="group" aria-label="Filter by role">
          {recruiting.filters.map((f) => (
            <button
              className="chip"
              type="button"
              key={f.role}
              aria-pressed={role === f.role}
              onClick={() => setRole(f.role)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="class-grid">
          {classes.map((c) => {
            const dim = role !== "All" && !c.roles.includes(role);
            return (
              <div
                className={dim ? "class-card dim" : "class-card"}
                key={c.name}
                style={{ "--c": c.color } as React.CSSProperties}
              >
                <div className="top">
                  <img className="class-icon" src={c.icon} alt="" width={64} height={64} />
                  <div className="class-name">
                    <h3>{c.name}</h3>
                    <span className={"badge " + c.status}>{STATUS_LABEL[c.status]}</span>
                  </div>
                </div>
                <div className="specs">
                  {c.specs.map((s) => (
                    <span
                      className={
                        "spec " + s.status + (role !== "All" && s.role !== role ? " spec-muted" : "")
                      }
                      key={s.name}
                      title={`${s.name} · ${s.role} · ${STATUS_LABEL[s.status]}`}
                    >
                      <img src={s.icon} alt="" loading="lazy" />
                      {s.name}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
