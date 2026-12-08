//! Subagent DAG persistence (in-memory, serde-friendly).
//!
//! [`AgentGraph`] holds [`GraphNode`]s whose `deps` name earlier
//! nodes they depend on (must finish first). Building through
//! [`AgentGraph::add_node`] enforces the invariants — unique ids,
//! dependencies already present — which also makes cycles
//! impossible through that path (a self-dependency is simply an
//! unknown dependency at insertion time).
//!
//! The `nodes` field is public (and directly deserializable), so
//! [`AgentGraph::topo_order`] re-validates duplicates and missing
//! dependencies and reports cycles instead of trusting the data.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::{Deserialize, Serialize};

/// One node of a subagent DAG.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GraphNode {
    /// Unique node id.
    pub id: String,
    /// Human-readable label.
    pub label: String,
    /// Ids of nodes that must complete before this one may run.
    pub deps: Vec<String>,
}

impl GraphNode {
    /// A node with the given id, label, and dependencies.
    pub fn new(id: impl Into<String>, label: impl Into<String>, deps: Vec<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            deps,
        }
    }
}

/// Failures from graph construction and ordering.
#[derive(Debug, thiserror::Error)]
pub enum GraphError {
    /// A node with this id already exists.
    #[error("duplicate node id `{id}`")]
    DuplicateNode {
        /// The duplicated id.
        id: String,
    },
    /// A dependency refers to a node that is not in the graph.
    #[error("node `{node}` depends on unknown node `{dependency}`")]
    UnknownDependency {
        /// The node carrying the dependency.
        node: String,
        /// The missing dependency id.
        dependency: String,
    },
    /// The node itself is malformed (currently: empty id).
    #[error("invalid node `{id}`: {reason}")]
    InvalidNode {
        /// The offending node id (may itself be empty).
        id: String,
        /// Why it is invalid.
        reason: &'static str,
    },
    /// Ordering is impossible: these nodes form (or hang off) a
    /// dependency cycle. Sorted lexicographically.
    #[error("dependency cycle involving nodes: {}", nodes.join(", "))]
    Cycle {
        /// Unorderable node ids, sorted.
        nodes: Vec<String>,
    },
}

pub type Result<T> = std::result::Result<T, GraphError>;

/// A subagent DAG. `nodes` is public for construction/serde
/// transparency; prefer [`AgentGraph::add_node`] so its
/// invariants are checked at insertion time.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentGraph {
    /// Nodes in insertion order.
    pub nodes: Vec<GraphNode>,
}

impl AgentGraph {
    /// An empty graph.
    pub fn new() -> Self {
        Self::default()
    }

    /// Number of nodes.
    pub fn len(&self) -> usize {
        self.nodes.len()
    }

    /// Whether the graph has no nodes.
    pub fn is_empty(&self) -> bool {
        self.nodes.is_empty()
    }

    /// Look up a node by id.
    pub fn get(&self, id: &str) -> Option<&GraphNode> {
        self.nodes.iter().find(|node| node.id == id)
    }

    /// Add `node`, enforcing the graph invariants: non-empty id,
    /// no duplicate id, and every dependency already present.
    /// Duplicate entries within `deps` are collapsed (first
    /// occurrence kept). A self-dependency fails as an unknown
    /// dependency, since the node is not yet in the graph.
    pub fn add_node(&mut self, mut node: GraphNode) -> Result<()> {
        if node.id.is_empty() {
            return Err(GraphError::InvalidNode {
                id: node.id.clone(),
                reason: "node id must be non-empty",
            });
        }
        if self.get(&node.id).is_some() {
            return Err(GraphError::DuplicateNode { id: node.id });
        }
        let mut deps: Vec<String> = Vec::with_capacity(node.deps.len());
        for dep in &node.deps {
            if self.get(dep).is_none() {
                return Err(GraphError::UnknownDependency {
                    node: node.id.clone(),
                    dependency: dep.clone(),
                });
            }
            if !deps.contains(dep) {
                deps.push(dep.clone());
            }
        }
        node.deps = deps;
        self.nodes.push(node);
        Ok(())
    }

    /// Kahn topological order: dependencies before dependents.
    ///
    /// Deterministic: whenever several nodes are ready, the
    /// lexicographically smallest id goes first, so the result
    /// depends only on the graph, not on insertion order.
    ///
    /// The graph is re-validated first (duplicate ids, missing
    /// dependencies), since `nodes` is publicly constructible;
    /// nodes left unorderable by a cycle yield
    /// [`GraphError::Cycle`] with the sorted remaining ids.
    pub fn topo_order(&self) -> Result<Vec<String>> {
        let mut ids: BTreeSet<&str> = BTreeSet::new();
        for node in &self.nodes {
            if !ids.insert(node.id.as_str()) {
                return Err(GraphError::DuplicateNode {
                    id: node.id.clone(),
                });
            }
        }
        // dependents[dep] = nodes waiting on dep; indegree counts
        // distinct deps per node.
        let mut indegree: BTreeMap<&str, usize> = BTreeMap::new();
        let mut dependents: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
        for node in &self.nodes {
            let unique_deps: BTreeSet<&str> = node.deps.iter().map(String::as_str).collect();
            for dep in &unique_deps {
                if !ids.contains(dep) {
                    return Err(GraphError::UnknownDependency {
                        node: node.id.clone(),
                        dependency: (*dep).to_owned(),
                    });
                }
                dependents.entry(dep).or_default().push(node.id.as_str());
            }
            indegree.insert(node.id.as_str(), unique_deps.len());
        }

        let mut ready: BTreeSet<&str> = indegree
            .iter()
            .filter(|(_, count)| **count == 0)
            .map(|(id, _)| *id)
            .collect();
        let mut order: Vec<String> = Vec::with_capacity(self.nodes.len());
        while let Some(id) = ready.pop_first() {
            order.push(id.to_owned());
            if let Some(waiting) = dependents.get(id) {
                for dependent in waiting {
                    let count = indegree.get_mut(dependent).expect("known dependent");
                    *count -= 1;
                    if *count == 0 {
                        ready.insert(dependent);
                    }
                }
            }
        }
        if order.len() != self.nodes.len() {
            let done: HashSet<&str> = order.iter().map(String::as_str).collect();
            let mut remaining: Vec<String> = self
                .nodes
                .iter()
                .map(|node| node.id.clone())
                .filter(|id| !done.contains(id.as_str()))
                .collect();
            remaining.sort();
            return Err(GraphError::Cycle { nodes: remaining });
        }
        Ok(order)
    }

    /// Nodes not in `done` whose dependencies are all in `done`,
    /// sorted lexicographically. Ids in `done` that are not graph
    /// nodes are ignored. (Unlike [`AgentGraph::topo_order`] this
    /// is infallible and does not re-validate the graph; it assumes
    /// the invariants [`AgentGraph::add_node`] maintains.)
    pub fn ready_nodes(&self, done: &HashSet<String>) -> Vec<String> {
        let mut ready: Vec<String> = self
            .nodes
            .iter()
            .filter(|node| !done.contains(&node.id))
            .filter(|node| node.deps.iter().all(|dep| done.contains(dep)))
            .map(|node| node.id.clone())
            .collect();
        ready.sort();
        ready
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: &str, deps: &[&str]) -> GraphNode {
        GraphNode::new(
            id,
            format!("label-{id}"),
            deps.iter().map(|s| (*s).to_owned()).collect(),
        )
    }

    fn done(ids: &[&str]) -> HashSet<String> {
        ids.iter().map(|s| (*s).to_owned()).collect()
    }

    fn diamond() -> AgentGraph {
        // a -> {b, c} -> d, inserted c before b on purpose.
        let mut graph = AgentGraph::new();
        graph.add_node(node("a", &[])).unwrap();
        graph.add_node(node("c", &["a"])).unwrap();
        graph.add_node(node("b", &["a"])).unwrap();
        graph.add_node(node("d", &["b", "c"])).unwrap();
        graph
    }

    #[test]
    fn topo_order_respects_deps_with_lexicographic_tie_break() {
        assert_eq!(diamond().topo_order().unwrap(), ["a", "b", "c", "d"]);
        // Independent nodes come out sorted, not insertion-ordered.
        let mut graph = AgentGraph::new();
        for id in ["z", "a", "m"] {
            graph.add_node(node(id, &[])).unwrap();
        }
        assert_eq!(graph.topo_order().unwrap(), ["a", "m", "z"]);
    }

    #[test]
    fn topo_order_linear_chain_and_empty() {
        assert_eq!(
            AgentGraph::new().topo_order().unwrap(),
            Vec::<String>::new()
        );
        let mut graph = AgentGraph::new();
        graph.add_node(node("a", &[])).unwrap();
        graph.add_node(node("b", &["a"])).unwrap();
        graph.add_node(node("c", &["b"])).unwrap();
        assert_eq!(graph.topo_order().unwrap(), ["a", "b", "c"]);
    }

    #[test]
    fn add_node_rejects_duplicate_unknown_self_and_empty() {
        let mut graph = AgentGraph::new();
        graph.add_node(node("a", &[])).unwrap();
        assert!(matches!(
            graph.add_node(node("a", &[])),
            Err(GraphError::DuplicateNode { .. })
        ));
        assert!(matches!(
            graph.add_node(node("b", &["missing"])),
            Err(GraphError::UnknownDependency { node, dependency })
            if node == "b" && dependency == "missing"
        ));
        assert!(matches!(
            graph.add_node(node("b", &["b"])),
            Err(GraphError::UnknownDependency { .. })
        ));
        assert!(matches!(
            graph.add_node(node("", &[])),
            Err(GraphError::InvalidNode { .. })
        ));
        assert_eq!(graph.len(), 1);
    }

    #[test]
    fn add_node_collapses_duplicate_deps() {
        let mut graph = AgentGraph::new();
        graph.add_node(node("a", &[])).unwrap();
        graph.add_node(node("b", &["a", "a"])).unwrap();
        assert_eq!(graph.get("b").unwrap().deps, ["a"]);
        assert_eq!(graph.topo_order().unwrap(), ["a", "b"]);
    }

    #[test]
    fn cycle_detected_for_directly_constructed_graph() {
        // add_node cannot create a cycle; the public field can.
        let graph = AgentGraph {
            nodes: vec![node("a", &["b"]), node("b", &["a"])],
        };
        assert!(matches!(
            graph.topo_order(),
            Err(GraphError::Cycle { nodes }) if nodes == ["a", "b"]
        ));
    }

    #[test]
    fn topo_order_validates_missing_dep_and_duplicate_ids() {
        let missing = AgentGraph {
            nodes: vec![node("a", &["ghost"])],
        };
        assert!(matches!(
            missing.topo_order(),
            Err(GraphError::UnknownDependency { .. })
        ));
        let dup = AgentGraph {
            nodes: vec![node("a", &[]), node("a", &[])],
        };
        assert!(matches!(
            dup.topo_order(),
            Err(GraphError::DuplicateNode { .. })
        ));
    }

    #[test]
    fn ready_nodes_progression() {
        let graph = diamond();
        assert_eq!(graph.ready_nodes(&done(&[])), ["a"]);
        assert_eq!(graph.ready_nodes(&done(&["a"])), ["b", "c"]);
        // c only depends on a, so it is ready alongside b's completion;
        // d still waits for c.
        assert_eq!(graph.ready_nodes(&done(&["a", "b"])), ["c"]);
        assert_eq!(graph.ready_nodes(&done(&["a", "b", "c"])), ["d"]);
        assert!(graph.ready_nodes(&done(&["a", "b", "c", "d"])).is_empty());
        // Unknown ids in `done` are ignored.
        assert_eq!(graph.ready_nodes(&done(&["ghost"])), ["a"]);
    }

    #[test]
    fn serde_roundtrip_preserves_graph_and_order() {
        let graph = diamond();
        let json = serde_json::to_string(&graph).expect("serialize");
        let back: AgentGraph = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, graph);
        assert_eq!(back.topo_order().unwrap(), ["a", "b", "c", "d"]);
        assert_eq!(back.get("d").unwrap().label, "label-d");
    }

    #[test]
    fn serde_cyclic_data_reports_cycle_on_order() {
        let json = r#"{"nodes":[
            {"id":"a","label":"A","deps":["b"]},
            {"id":"b","label":"B","deps":["a"]}
        ]}"#;
        let graph: AgentGraph = serde_json::from_str(json).expect("deserialize");
        assert!(matches!(
            graph.topo_order(),
            Err(GraphError::Cycle { nodes }) if nodes == ["a", "b"]
        ));
    }
}
