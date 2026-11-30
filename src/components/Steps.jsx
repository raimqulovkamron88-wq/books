// "Savat → Buyurtma → To'lov → Tayyor" — ustoz qayerda turganini ko'radi
const ALL = ['Savat', 'Buyurtma', 'To\'lov', 'Tayyor'];

export default function Steps({ current = 0, labels = ALL }) {
  return (
    <ol className="flow-steps" aria-label="Bosqichlar">
      {labels.map((l, i) => (
        <li key={l} className={i < current ? 'done' : i === current ? 'now' : ''}>
          <i>{i < current ? '✓' : i + 1}</i><span>{l}</span>
        </li>
      ))}
    </ol>
  );
}
