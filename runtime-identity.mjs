/** Equal-time trigger ordering uses the runtime's default Intl collation. */
export function resolvedTriggerCollation() {
  const {locale,usage,sensitivity,ignorePunctuation,collation,numeric,caseFirst}=new Intl.Collator().resolvedOptions();
  return {locale,usage,sensitivity,ignorePunctuation,collation,numeric,caseFirst};
}

/** Caller settings cannot replace the collation that the simulation actually uses. */
export function withTriggerCollation(settings={}) {
  return {...settings,triggerCollation:resolvedTriggerCollation()};
}
