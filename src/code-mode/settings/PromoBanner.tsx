/**
 * Promo banner slot (formerly a "Meet Redchats Bot" signup card).
 *
 * There is no Redchats Bot signup flow on any host path, so the card
 * must not render: a dismissible promo whose call-to-action can only
 * ever be a dead button is worse than no promo. The component stays
 * (Customize/Marketplace import it) but renders nothing until a real
 * product notice has a real data source and a real action.
 */
export default function PromoBanner() {
  return null;
}
