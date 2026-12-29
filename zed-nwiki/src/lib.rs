use zed_extension_api as zed;
use zed::settings::LspSettings;

struct NwikiExtension {
    lsp_script: Option<String>,
}

/// Injected by prepare-dev.mjs for local Zed dev installs (`None` in repo source).
const DEV_LSP_SCRIPT: Option<&str> = None;

fn resolve_node(worktree: &zed::Worktree) -> String {
    if let Ok(path) = zed::node_binary_path() {
        return path;
    }
    worktree
        .which("node")
        .unwrap_or_else(|| "node".to_string())
}

fn command_env(env: Option<std::collections::HashMap<String, String>>) -> zed::EnvVars {
    env.map(|map| map.into_iter().collect())
        .unwrap_or_default()
}

impl NwikiExtension {
    fn worktree_lsp_script(&self, worktree: &zed::Worktree, relative: &str) -> Option<String> {
        if worktree.read_text_file(relative).is_ok() {
            let root = worktree.root_path();
            let sep = if root.ends_with('/') { "" } else { "/" };
            return Some(format!("{root}{sep}{relative}"));
        }
        None
    }

    fn resolve_lsp(&mut self, worktree: &zed::Worktree) -> Option<String> {
        if let Some(path) = self.lsp_script.clone() {
            return Some(path);
        }

        if let Ok(settings) = LspSettings::for_worktree("nwiki-lsp", worktree) {
            if let Some(binary) = settings.binary {
                if let Some(path) = binary.path.filter(|p| !p.is_empty()) {
                    self.lsp_script = Some(path.clone());
                    return Some(path);
                }
            }
        }

        if let Some(path) = worktree.which("nwiki-lsp") {
            self.lsp_script = Some(path.clone());
            return Some(path);
        }

        if let Some(path) = self.worktree_lsp_script(worktree, "nwiki-lsp/bin/nwiki-lsp.js") {
            self.lsp_script = Some(path.clone());
            return Some(path);
        }

        if let Some(path) = DEV_LSP_SCRIPT.filter(|p| !p.is_empty()) {
            self.lsp_script = Some(path.to_string());
            return Some(path.to_string());
        }

        None
    }

    fn lsp_settings(worktree: &zed::Worktree) -> Option<zed::serde_json::Value> {
        LspSettings::for_worktree("nwiki-lsp", worktree)
            .ok()
            .and_then(|s| s.settings)
    }
}

impl zed::Extension for NwikiExtension {
    fn new() -> Self {
        Self { lsp_script: None }
    }

    fn language_server_command(
        &mut self,
        language_server_id: &zed::LanguageServerId,
        worktree: &zed::Worktree,
    ) -> zed::Result<zed::Command> {
        if language_server_id.as_ref() != "nwiki-lsp" {
            return Err("unknown language server".to_string());
        }

        if let Ok(settings) = LspSettings::for_worktree("nwiki-lsp", worktree) {
            if let Some(binary) = settings.binary {
                if let Some(path) = binary.path.filter(|p| !p.is_empty()) {
                    let mut args = binary.arguments.unwrap_or_default();
                    if path.ends_with(".js") {
                        let node = resolve_node(worktree);
                        let mut script_args = vec![path];
                        script_args.append(&mut args);
                        return Ok(zed::Command {
                            command: node,
                            args: script_args,
                            env: command_env(binary.env),
                        });
                    }
                    return Ok(zed::Command {
                        command: path,
                        args,
                        env: command_env(binary.env),
                    });
                }
            }
        }

        let script = self
            .resolve_lsp(worktree)
            .ok_or_else(|| "nwiki-lsp not found (run zed-nwiki npm run prepare:dev)".to_string())?;

        let node = resolve_node(worktree);

        Ok(zed::Command {
            command: node,
            args: vec![script],
            env: Default::default(),
        })
    }

    fn language_server_initialization_options(
        &mut self,
        language_server_id: &zed::LanguageServerId,
        worktree: &zed::Worktree,
    ) -> zed::Result<Option<zed::serde_json::Value>> {
        if language_server_id.as_ref() != "nwiki-lsp" {
            return Ok(None);
        }
        let settings = LspSettings::for_worktree("nwiki-lsp", worktree)?;
        Ok(settings
            .initialization_options
            .or(settings.settings.clone()))
    }

    fn language_server_workspace_configuration(
        &mut self,
        language_server_id: &zed::LanguageServerId,
        worktree: &zed::Worktree,
    ) -> zed::Result<Option<zed::serde_json::Value>> {
        if language_server_id.as_ref() != "nwiki-lsp" {
            return Ok(None);
        }
        Ok(Self::lsp_settings(worktree))
    }
}

zed::register_extension!(NwikiExtension);