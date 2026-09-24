import Image from 'next/image';

export function VegaBrand() {
  return (
    <div className="vega-brand" aria-label="VegaFact">
      <span className="vega-brand__mark" aria-hidden="true">
        <Image src="/vegafact-logo.svg" alt="" width={40} height={40} priority />
      </span>
      <span className="vega-brand__name">Vega<span>Fact</span></span>
    </div>
  );
}
