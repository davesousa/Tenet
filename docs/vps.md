# Tenet on a Linux VPS

Use a single trusted Linux account with Git, Python 3.12 or newer and a working systemd user session. Run these commands as the project owner. The desktop and VPS have independent projects, browser drafts and Codex sign-ins. Only application code comes from GitHub.

## Give your agent this instruction

> Update Tenet from https://github.com/davesousa/Tenet using the managed Linux update command in docs/vps.md. Use the account that installed it. Report the previous and running commits and the health check. If busy, wait and retry. Leave projects, local edits and configuration intact. Stop and report any failure.

## Update an existing installation

Save open work first. Run on the VPS from any directory.

```sh
python3 ~/.local/share/tenet/current/tenet.py update
```

The command fetches GitHub main on demand. It checks the running build and skips the restart when already current. A new commit gets a separate release directory and runs the Python tests with temporary storage. A failed fetch or test leaves the running service alone.

During the switch Tenet blocks new API requests and checks for active requests and background jobs. If busy, retry after the work finishes. It copies the project index and approved state from `.state` before restarting. The updater checks the running commit and home page and attempts to restart the previous build if either check fails. Refresh open tabs after success. Expect a short interruption during restart.

## Working in an existing checkout

After updating, refresh Tenet. An imported project marked **Copy only** still writes to its separate copy. [Connect the live folder](guide.md#connect-an-imported-project-to-its-live-folder) using the absolute VPS checkout path. The service account needs access to that folder. Updating Tenet alone never links a checkout or changes its documents.

## First install

On the VPS, check that `systemctl --user status` can reach the user manager. For AI features, install and sign in to Codex CLI under this account before setup. The service captures the install shell's PATH. CLI detection alone cannot confirm model access.

```sh
git clone https://github.com/davesousa/Tenet.git ~/tenet-source
python3 ~/tenet-source/tenet.py install
```

The installer fetches main independently. The source clone is optional after installation. Default storage is `~/TenetProjects`. On first install you can specify `--data /absolute/path/to/workspace` and `--port 4318`. To reuse an older workspace, point to the directory containing its hidden `.state` folder and stop any other Tenet process using it. Repeating install keeps the existing settings. To keep the service running after logout and across restarts, have the VPS administrator enable lingering for that user if needed.

From your desktop, forward the same port on both ends. Replace the SSH destination with your account and host.

```sh
ssh -N -L 127.0.0.1:4318:127.0.0.1:4318 user@your-vps
```

Open [the VPS workspace](http://127.0.0.1:4318/) while connected. Keep the server on loopback. Tenet has no public login. The browser and server ports must match for API calls. Use a distinct port for each machine to separate browser drafts and audits. Local Tenet normally uses 4317. Enter a path on the VPS when importing. A desktop folder picker cannot select a remote path.

## Check and recover

```sh
python3 ~/.local/share/tenet/current/tenet.py status
systemctl --user status tenet.service
journalctl --user -u tenet.service -n 40
```

To return a running installation to the previous build, run the following command once.

```sh
python3 ~/.local/share/tenet/current/tenet.py rollback
```

Rollback switches application code only. The next update returns to main. If the service is down, inspect the logs and fix the cause before running `systemctl --user restart tenet.service`. If the installer failed before first startup, resolve the error and retry install from the source clone.

Keep a separate backup of the entire data directory including hidden files, project folders and revision history. The updater's private state snapshots under `~/.local/share/tenet/backups` cover only `.state`. Browser drafts stay in the browser. Release directories and snapshots accumulate locally. Preserve the targets of both `current` and `previous` when managing disk space. Develop changes in a separate checkout because the service switches between release directories.

For maintainers, `python3 tests/deploy.py` exercises a temporary Git repository, simulated service commands and real Linux server processes. It checks update, busy refusal, rollback, failed startup and project integrity. Run a service check after installation on the target host.
