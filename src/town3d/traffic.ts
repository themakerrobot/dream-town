/** 자동차 흐름 — 화면과 상관없는 계산만 */
export interface Lane { axis: 'x' | 'z'; lane: number; dir: 1 | -1; min: number; max: number; speed: number; at: number; length: number }

/** 길 위의 지금 자리 */
export const carPos = (c: Lane) => (c.dir > 0 ? c.min + c.at * (c.max - c.min) : c.max - c.at * (c.max - c.min));

/**
 * 모두 dt 초만큼 나아간다. 앞에 사람이 있으면 자리를 내주고, 앞차와 가까우면 멈춘다.
 * quiet 를 주면 사람 옆 차선까지 그 너비만큼 막는다(장소 화면에서 차가 아이를 가리지 않게).
 */
export function drive(cars: Lane[], dt: number, person: { x: number; z: number }, quiet = 0) {
  for (const c of cars) {
    const span = c.max - c.min;
    const here = carPos(c);
    const ahead = ((c.axis === 'x' ? person.x : person.z) - here) * c.dir;
    const side = Math.abs((c.axis === 'x' ? person.z : person.x) - c.lane);
    const room = c.length / 2 + (quiet ? 1.8 : 1.1);
    /* 옆 차선 — 이미 앞을 지나는 차는 보내고, 오는 차만 세운다 */
    if (side >= 0.7 && side < quiet && ahead > room && ahead < room + 0.4) continue;
    if (side < 0.7 && ahead > -0.3 && ahead < room) {
      /* 사람이 코앞에 들어섰으면 천천히 물러선다 */
      if (ahead < room - 0.1) c.at = (c.at - (1.4 * dt) / span + 1) % 1;
      continue;
    }
    let step = (c.speed * dt) / span;
    for (const f of cars) {
      if (f === c || f.axis !== c.axis || f.lane !== c.lane || f.dir !== c.dir) continue;
      /* 길 끝에서 처음으로 이어지는 고리로 보고 앞차까지의 빈틈을 잰다 */
      const gap = (((f.at - c.at) % 1) + 1) % 1 - ((c.length + f.length) / 2 + 0.6) / span;
      step = Math.min(step, Math.max(0, gap));
    }
    c.at = (c.at + step) % 1;
  }
}
