import assert from 'node:assert/strict';
import {bodies} from '../dist/data.js';
const get=id=>bodies.find(b=>b.id===id), planets=bodies.filter(b=>!['moon','sun'].includes(b.id)), earth=get('earth'), moon=get('moon'), sun=get('sun');
assert.equal(new Set(bodies.map(b=>b.id)).size,10);
assert.deepEqual(planets.map(p=>p.id),['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune']);
for(const [i,p] of planets.entries()) {
  assert.ok(p.axis > (planets[i-1]?.axis ?? 0)); assert.ok(p.period > (planets[i-1]?.period ?? 0));
  assert.ok(p.radius>0 && p.radius<sun.radius);
  assert.ok(p.tilt>=0 && p.tilt<=180);
  assert.ok(Math.abs((p.axis/earth.axis)**3 / (p.period/earth.period)**2 - 1) < .05);
}
for (const b of bodies) {
  assert.match(new URL(b.source).hostname,/^science\.nasa\.gov$/);
  assert.ok(b.facts.length>=2);
}
assert.equal(sun.axis,0); assert.equal(sun.period,0); assert.equal(sun.radius,695700);
assert.equal(moon.axis,384400); assert.ok(Math.abs(moon.axis/(2*earth.radius)-30.168)<.001);
assert.ok(Math.abs(moon.radius/earth.radius-.2727)<.0001);
assert.ok(Math.abs(get('neptune').axis/earth.axis-30.18)<.01);
assert.ok(get('venus').tilt>90 && get('uranus').tilt>90);
console.error('PASS: 10 body records; ordering, units, Earth–Moon and Neptune ratios, orbit-period plausibility, data source structure');
