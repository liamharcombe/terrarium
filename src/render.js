/** Renderer: every visible dot corresponds to a developed body part. No fake life. */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha: false});
    if (!this.ctx) throw new Error('Canvas 2D is unavailable');
    this.field = document.createElement('canvas');
    this.fctx = this.field.getContext('2d', {alpha: false});
    this.lastFieldTick = -1;
    this.lastWidth = 0; this.lastHeight = 0;
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width*dpr));
    const h = Math.max(1, Math.round(rect.height*dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
      this.lastFieldTick = -1;
    }
  }
  draw(world, showField = true) {
    this.resize();
    const w = this.canvas.width, h = this.canvas.height;
    const ctx = this.ctx;
    ctx.fillStyle = '#071016'; ctx.fillRect(0, 0, w, h);
    if (showField) {
      if (this.lastFieldTick < 0 || world.tick - this.lastFieldTick >= 16 ||
          this.lastWidth !== world.width || this.lastHeight !== world.height) {
        this.paintField(world);
        this.lastFieldTick = world.tick;
        this.lastWidth = world.width; this.lastHeight = world.height;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = .88;
      ctx.drawImage(this.field, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    const sx = w/world.width, sy = h/world.height;
    const radius = Math.max(1.05, Math.min(4.1, Math.min(sx, sy)*.74));
    const spread = Math.min(sx, sy);
    // Use real body-part geometry and genuine lineage hues. A muted halo is
    // just a second rendering pass of the same parts, not added creatures.
    const outlines = world.organisms.length < 240;
    for (const o of world.organisms) {
      const sn = Math.sin(o.heading), cs = Math.cos(o.heading);
      const hue = Math.round(o.hue*360);
      const alpha = Math.min(.92, .52 + o.energy/220);
      const coords = [];
      for (const p of o.body) {
        const px = ((Math.round(o.x + p.x*cs - p.y*sn)%world.width)+world.width)%world.width;
        const py = ((Math.round(o.y + p.x*sn + p.y*cs)%world.height)+world.height)%world.height;
        coords.push([px*sx+sx/2, py*sy+sy/2, p]);
      }
      if (outlines && spread > 1.4) {
        const byKey = new Map();
        for (let i = 0; i < o.body.length; i++) byKey.set(`${o.body[i].x},${o.body[i].y}`, i);
        ctx.strokeStyle = `hsla(${hue},48%,62%,${alpha*.22})`;
        ctx.lineWidth = Math.max(.7, radius*.65);
        ctx.beginPath();
        for (let i = 0; i < o.body.length; i++) {
          const p = o.body[i];
          for (const key of [`${p.x+1},${p.y}`, `${p.x},${p.y+1}`]) {
            const other = byKey.get(key);
            if (other === undefined) continue;
            const [x1,y1] = coords[i], [x2,y2] = coords[other];
            // Avoid toroidal seams as long diagonal visual artifacts.
            if (Math.abs(x1-x2) > 2.5*sx || Math.abs(y1-y2) > 2.5*sy) continue;
            ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
          }
        }
        ctx.stroke();
      }
      ctx.fillStyle = `hsla(${hue},58%,60%,${alpha*.13})`;
      ctx.beginPath();
      for (const [x,y] of coords) {
        ctx.moveTo(x+radius*2.2,y); ctx.arc(x,y,radius*2.2,0,Math.PI*2);
      }
      ctx.fill();
      for (const [x,y,p] of coords) {
        const [photo,graze,bite,motor] = p.w;
        // Luminosity reflects actual enzyme allocation, not a random glow.
        const luminance = Math.round(48 + 24*photo + 10*motor - 8*bite);
        ctx.fillStyle = `hsla(${hue},${Math.round(43 + 28*graze)}%,${luminance}%,${alpha})`;
        ctx.beginPath(); ctx.arc(x,y,radius*(.68+.27*photo),0,Math.PI*2); ctx.fill();
      }
    }
  }
  paintField(world) {
    if (this.field.width !== world.width || this.field.height !== world.height) {
      this.field.width = world.width; this.field.height = world.height;
    }
    const image = this.fctx.createImageData(world.width, world.height);
    const a = image.data;
    for (let i = 0, j = 0; i < world.mineral.length; i++, j += 4) {
      const nutrients = Math.min(1, world.mineral[i]/3.6);
      const glow = world.lightBase[i]*world.season*world.sunlightScale;
      const v = Math.min(255, 18 + glow*19 + nutrients*19);
      a[j] = 5 + nutrients*5;
      a[j+1] = 11 + v*.48;
      a[j+2] = 17 + v*.67;
      a[j+3] = 255;
    }
    this.fctx.putImageData(image,0,0);
  }
}
