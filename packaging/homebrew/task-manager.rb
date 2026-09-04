# typed: strict
# frozen_string_literal: true

# Homebrew formula for @galileopy/task-manager. Lives in the tap repo
# galileopy/homebrew-tap as Formula/task-manager.rb; this copy is the source of
# truth and `packaging/homebrew/update.sh` refreshes url/sha256 from npm after a
# release and pushes it to the tap.
class TaskManager < Formula
  desc "Local-first GTD task manager and MCP server on top of Taskwarrior"
  homepage "https://github.com/galileopy/task-manager"
  url "https://registry.npmjs.org/@galileopy/task-manager/-/task-manager-0.1.0.tgz"
  sha256 "replaced_by_update_sh"
  license "AGPL-3.0-only"

  depends_on "node"
  depends_on "task"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink Dir["#{libexec}/bin/*"]
  end

  # `brew services start task-manager` runs the dashboard + MCP on :1024, the same
  # port `task-manager service install` uses. Pick one of the two, not both.
  service do
    run [opt_bin/"task-manager", "start"]
    environment_variables PORT: "1024", PATH: std_service_path_env
    keep_alive true
    log_path var/"log/task-manager.log"
    error_log_path var/"log/task-manager.log"
  end

  def caveats
    <<~EOS
      Provision the Taskwarrior contract and the app data dir once:
        task-manager setup
      Then either run it as a service:
        brew services start task-manager
      or in the foreground:
        PORT=1024 task-manager start
      Dashboard: http://localhost:1024   MCP: http://localhost:1024/mcp
    EOS
  end

  test do
    assert_match "Usage: task-manager", shell_output("#{bin}/task-manager --help")
  end
end
