// 도중에 목표를 바꿔도 현재 위치와 속도에서 이어지는 스프링.
// damping 1 = 튕김 없음, response = 반응 속도(초)
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Spring {
  constructor(value, onUpdate) { this.value = this.target = value; this.velocity = 0; this.onUpdate = onUpdate; this.raf = 0; }

  set(value) { this.stop(); this.value = this.target = value; this.velocity = 0; this.onUpdate(value); }

  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }

  to(target, { velocity = this.velocity, damping = 1, response = 0.35, rest = 0.5, done } = {}) {
    this.stop();
    this.target = target; this.velocity = velocity;
    if (calm.matches) { this.set(target); done?.(); return; }
    const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
    let last = performance.now();
    const step = (now) => {
      let dt = Math.min(0.064, Math.max(0, now - last) / 1000);
      last = now;
      for (; dt > 0; dt -= 0.004) {
        const h = Math.min(dt, 0.004);
        this.velocity += (k * (target - this.value) - c * this.velocity) * h;
        this.value += this.velocity * h;
      }
      if (Math.abs(target - this.value) < rest && Math.abs(this.velocity) < rest * 20) { this.set(target); done?.(); return; }
      this.onUpdate(this.value);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
}

// 손을 뗀 속도로 어디까지 갈지 예측
export const project = (velocity, rate = 0.998) => (velocity / 1000) * rate / (1 - rate);
// 끝을 넘으면 점점 뻑뻑하게
export const rubber = (over, size) => (over * size * 0.55) / (size + 0.55 * Math.abs(over));
