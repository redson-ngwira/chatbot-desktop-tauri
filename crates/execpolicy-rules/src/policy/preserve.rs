use super::Policy;
use super::RequirementsExecPolicy;
use crate::executable_name::executable_path_lookup_key;
use crate::rule::PrefixRule;
use crate::rule::RuleRef;
use crate::rule::canonical_key;
use redchats_utils::absolute_path::AbsolutePathBuf;

impl Policy {
    /// Check that a transported snapshot still enforces the destination's managed rules.
    /// Exact path matches can suppress basename matching, and a later network grant can
    /// override a managed denial for the same host.
    pub fn preserves_managed_requirements(&self, requirements: &RequirementsExecPolicy) -> bool {
        let managed = requirements.as_ref();
        if self.host_executables() != managed.host_executables() {
            return false;
        }
        for (program, rules) in managed.rules().iter_all() {
            if rules
                .iter()
                .any(|rule| !self.contains_prefix_rule(program, rule))
            {
                return false;
            }
        }
        for (program, rules) in self.rules().iter_all() {
            let Ok(path) = AbsolutePathBuf::try_from(program.as_str()) else {
                continue;
            };
            // A differently cased path can shadow a managed basename at that spelling.
            if rules.iter().any(|rule| {
                rule.as_any()
                    .downcast_ref::<PrefixRule>()
                    .is_some_and(|rule| rule.pattern.canonical_matching)
            }) && let Some(name) = executable_path_lookup_key(path.as_path())
                && managed.rules().iter_all().any(|(program, fallbacks)| {
                    canonical_key(program).eq(canonical_key(&name))
                        && rules
                            .iter()
                            .filter(|rule| {
                                rule.as_any()
                                    .downcast_ref::<PrefixRule>()
                                    .is_some_and(|prefix| prefix.pattern.canonical_matching)
                                    && !managed.contains_prefix_rule(rule.program(), rule)
                            })
                            .any(|rule| {
                                fallbacks
                                    .iter()
                                    .any(|fallback| can_weaken_fallback(rule, fallback, rules))
                            })
                })
            {
                return false;
            }
            if let Some((_, fallback_rules)) = managed.host_executable_rules(&path)
                && rules.iter().any(|rule| {
                    !managed.contains_prefix_rule(program, rule)
                        && fallback_rules
                            .iter()
                            .any(|fallback| can_weaken_fallback(rule, fallback, rules))
                })
            {
                return false;
            }
        }
        let (_, required_denials) = managed.compiled_network_domains();
        let (_, snapshot_denials) = self.compiled_network_domains();
        required_denials
            .iter()
            .all(|host| snapshot_denials.contains(host))
    }

    fn contains_prefix_rule(&self, program: &str, rule: &RuleRef) -> bool {
        let Some(prefix) = rule.as_any().downcast_ref::<PrefixRule>() else {
            return false;
        };
        self.rules().get_vec(program).is_some_and(|rules| {
            rules
                .iter()
                .any(|candidate| candidate.as_any().downcast_ref::<PrefixRule>() == Some(prefix))
        })
    }
}

fn can_weaken_fallback(exact: &RuleRef, fallback: &RuleRef, path_rules: &[RuleRef]) -> bool {
    let (Some(exact), Some(fallback)) = (
        exact.as_any().downcast_ref::<PrefixRule>(),
        fallback.as_any().downcast_ref::<PrefixRule>(),
    ) else {
        return true;
    };
    if exact.decision >= fallback.decision {
        return false;
    }
    let fallback_decision = fallback.decision;
    let exact = &exact.pattern;
    let fallback = &fallback.pattern;
    let length = exact.rest.len().max(fallback.rest.len());
    // Where both rules constrain an argument, use the case-sensitive spellings
    // if available. A missing token leaves the other rule's alternatives unrestricted.
    let overlap_at = |i: usize| {
        let (source, filter) = if i >= exact.rest.len()
            || (i < fallback.rest.len() && exact.canonical_matching && !fallback.canonical_matching)
        {
            (fallback, exact)
        } else {
            (exact, fallback)
        };
        source.rest[i].alternatives().iter().filter_map(move |arg| {
            let matches = filter.rest.get(i).is_none_or(|token| {
                token
                    .alternatives()
                    .iter()
                    .any(|alt| filter.tokens_equal(alt, arg))
            });
            matches.then_some((arg, source.canonical_matching))
        })
    };
    if (0..length).any(|i| overlap_at(i).next().is_none()) {
        return false;
    }
    // A protecting exact rule must cover every spelling in the overlap.
    !path_rules.iter().any(|rule| {
        let Some(rule) = rule.as_any().downcast_ref::<PrefixRule>() else {
            return false;
        };
        rule.decision >= fallback_decision
            && (!exact.canonical_matching || rule.pattern.canonical_matching)
            && rule.pattern.rest.len() <= length
            && rule.pattern.rest.iter().enumerate().all(|(i, token)| {
                overlap_at(i).all(|(arg, insensitive)| {
                    // For a folded overlap, an exact spelling alone proves coverage
                    // only for ASCII tokens without letters.
                    let needs_fold = insensitive
                        && (!arg.is_ascii() || arg.bytes().any(|b| b.is_ascii_alphabetic()));
                    (!needs_fold || rule.pattern.canonical_matching)
                        && token
                            .alternatives()
                            .iter()
                            .any(|alt| rule.pattern.tokens_equal(alt, arg))
                })
            })
    })
}
