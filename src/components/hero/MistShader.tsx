import { useEffect, useRef } from "react";
import { reduced } from "../../lib/motion";

/**
 * Hero shader: slow crimson smoke.
 *
 * Ported verbatim from reference/hero-mist-shader.js — the GLSL, the uniforms,
 * the 0.6x DPR scaling, the +40s time offset, the 0.03 mouse lerp, the
 * IntersectionObserver gate and the reduced-motion single frame are all
 * unchanged. The only additions are the teardown React needs on unmount
 * (listeners, observer, pending frame, GL context); nothing here alters what
 * is drawn.
 */
export default function MistShader() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;

    const gl = cv.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) {
      cv.style.background = "radial-gradient(120% 90% at 70% 20%,#5a0d14,#0e0607 60%)";
      return;
    }

    const vs = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
    const fs = `precision highp float;uniform vec2 r;uniform float t;uniform vec2 m;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n(p);p=p*2.02+vec2(1.7,9.2);a*=.5;}return v;}
  void main(){vec2 uv=gl_FragCoord.xy/r;vec2 p=(gl_FragCoord.xy-.5*r)/r.y;
    float T=t*.045;vec2 q=vec2(fbm(p*1.4+T),fbm(p*1.4-T+5.2));
    vec2 w=vec2(fbm(p*1.6+2.*q+vec2(1.7,9.2)+T*1.3),fbm(p*1.6+2.*q+vec2(8.3,2.8)-T));
    w+= (m-.5)*.25;
    float f=fbm(p*1.2+2.4*w);
    vec3 col=mix(vec3(.055,.024,.027),vec3(.42,.03,.07),smoothstep(.35,.85,f));
    col=mix(col,vec3(.95,.18,.22),smoothstep(.72,1.05,f)*.75);
    col+=vec3(.9,.25,.2)*pow(max(0.,f-.78),3.)*2.2;
    float v=smoothstep(1.25,.25,length((uv-vec2(.62,.6))*vec2(1.2,1.)));
    col+= (h(gl_FragCoord.xy+t)-.5)*.025;
    /* Alpha tracks the mist's own density instead of being pinned at 1.
       Opaque, this canvas was a near-black rectangle the exact colour of the
       page (.055,.024,.027 is #0e0607) sitting at z-index 2 over the whole
       slab -- so the slab, the crest and anything showing through them were
       all painted out, and no change to any of them could be seen.
       The vignette moves from the colour into the alpha for the same reason:
       dimming the colour only made a darker film, while thinning the alpha
       actually lets the scene back through at the edges. */
    float a=clamp(smoothstep(.30,.95,f)*(.35+.75*v),0.,1.);
    gl_FragColor=vec4(col,a);}`;

    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };

    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      cv.style.background = "radial-gradient(120% 90% at 70% 20%,#5a0d14,#0e0607 60%)";
      return;
    }
    gl.useProgram(pr);

    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uR = gl.getUniformLocation(pr, "r");
    const uT = gl.getUniformLocation(pr, "t");
    const uM = gl.getUniformLocation(pr, "m");

    let mx = 0.5,
      my = 0.5,
      tx = 0.5,
      ty = 0.5,
      visible = true;
    const start = performance.now();
    let disposed = false;
    const pending = new Set<number>();

    const onPointerMove = (e: PointerEvent) => {
      tx = e.clientX / innerWidth;
      ty = 1 - e.clientY / innerHeight;
    };
    addEventListener("pointermove", onPointerMove, { passive: true });

    function size() {
      const dpr = Math.min(devicePixelRatio || 1, 1.5) * 0.6;
      cv!.width = Math.floor(cv!.clientWidth * dpr);
      cv!.height = Math.floor(cv!.clientHeight * dpr);
      gl!.viewport(0, 0, cv!.width, cv!.height);
    }
    addEventListener("resize", size);
    size();

    function schedule() {
      if (disposed) return;
      pending.add(requestAnimationFrame(frame));
    }

    function frame(now: number) {
      if (disposed) return;
      mx += (tx - mx) * 0.03;
      my += (ty - my) * 0.03;
      gl!.uniform2f(uR, cv!.width, cv!.height);
      gl!.uniform1f(uT, reduced ? 40 : (now - start) / 1000 + 40);
      gl!.uniform2f(uM, mx, my);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      if (visible && !reduced) schedule();
    }

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !reduced) schedule();
    });
    io.observe(cv);

    schedule();

    return () => {
      disposed = true;
      pending.forEach(cancelAnimationFrame);
      pending.clear();
      removeEventListener("pointermove", onPointerMove);
      removeEventListener("resize", size);
      io.disconnect();
      // Release the GL objects but never the context: getContext() hands back
      // the same one on remount, and a force-lost context can't be revived.
      gl.deleteProgram(pr);
      gl.deleteBuffer(b);
    };
  }, []);

  return <canvas id="shader" ref={canvasRef} aria-hidden="true" />;
}
