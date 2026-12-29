import { Icon } from "./Icon";

/** A rating as "4.25" and the drawn star; screen readers hear "4.25 stars". */
export function Rating({ value }: { value: number }) {
  return (
    <span className="rating">
      {value.toFixed(2)} <Icon name="star" className="tinted" />
      <span className="sr-only"> stars</span>
    </span>
  );
}
