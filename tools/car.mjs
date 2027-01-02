// Every picture a new car has to be good in, taken in the real game: garage, street, film and photo.
//   CAR=<id> node tools/shot.mjs '/' shots/<id> tools/car.mjs
const id = process.env.CAR ?? 'cobra-427';
const wait = 'const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), until = async (test) => { for (let i = 0; i < 400 && !test(); i++) await wait(100); };';
const view = (name) => [`garage-${name}`, `app.showroom.goTo('${name}')`, { wait: 2600 }];
const says = 'const s = app.drive.state; return `${app.city.car.root.name}, ${Math.round(Math.abs(s.speed) * 3.6)} km/h at ${s.position.x.toFixed(0)}, ${s.position.z.toFixed(0)}`';
export default [
  [null, `${wait} app.go('garage'); app.ui.showCar(app.ui.data.cars.find((c) => c.id === '${id}'), true); await until(() => app.showCar.root.name === '${id}'); await wait(1200); return app.showCar.root.name`, { size: [1600, 900], wait: 300 }],
  view('whole'), view('front'), view('fins'), view('wheel'), view('cabin'),
  [null, `${wait} app.go('maps'); await wait(500); void app.enter(); await until(() => app.mode === 'drive'); await wait(600)`, { wait: 300 }],
  ['chase', says, { key: 'w', hold: 5000, wait: 100 }], ['low', says, { key: 'c', wait: 900 }], ['bonnet', says, { key: 'c', wait: 900 }], ['cabin', says, { key: 'c', wait: 900 }],
  ['film', says, { key: 'k', wait: 3500 }], [null, null, { key: 'k', wait: 300 }],
  ['photo', null, { key: 'p', wait: 900 }], ['photo-turned', null, { drag: [[800, 450], [1250, 470]], wait: 900 }],
];
