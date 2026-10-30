import Image from 'next/image';

/** The mark is an index card with its rider; the name is set in the product's own type. */
export function VegaBrand() {
  return (
    <div className="vega-brand" aria-label="VegaFact">
      <Image className="vega-brand__mark" src="/vegafact-logo.svg" alt="" width={32} height={32} priority aria-hidden="true" />
      <span className="vega-brand__name">Vega<span>Fact</span></span>
    </div>
  );
}
