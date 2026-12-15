import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { firstValueFrom, toArray } from "rxjs"
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"

// This test exercises the real getBlockAdditionMappings against a fake
// child process, so it is unmocked here to override the global
// auto-mock from vitest.setup.ts.
vi.unmock("./getBlockAdditionMappings.js")

class FakeChildProcess extends EventEmitter {
  stdout = new PassThrough()
  stderr = new PassThrough()
  pid: number | undefined = undefined
}

const spawnRecords: Array<{
  args: string[]
  command: string
  process: FakeChildProcess
}> = []

vi.mock("node:child_process", () => ({
  spawn: vi.fn((command: string, args: string[]) => {
    const fakeProcess = new FakeChildProcess()
    spawnRecords.push({
      args,
      command,
      process: fakeProcess,
    })
    return fakeProcess
  }),
}))

vi.mock("./treeKillChild.js", () => ({
  treeKillOnUnsubscribe: () => () => {},
}))

const { getBlockAdditionMappings } = await import(
  "./getBlockAdditionMappings.js"
)

const getLatestSpawn = () => {
  const latest = spawnRecords.at(-1)
  if (latest === undefined) {
    throw new Error("Expected a spawned process.")
  }
  return latest
}

const waitForSpawn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve)
  })

describe(getBlockAdditionMappings.name, () => {
  beforeEach(() => {
    spawnRecords.length = 0
    vi.spyOn(console, "info").mockImplementation(() => {})
  })

  test("reads the Dolby Vision mappings from mkvinfo's header listing", async () => {
    const mappingsPromise = firstValueFrom(
      getBlockAdditionMappings("/media/feature.mkv"),
    )
    await waitForSpawn()

    const { args, command, process } = getLatestSpawn()
    expect(command).toBe("mkvinfo")
    expect(args).toEqual([
      "--ui-language",
      "en_US",
      "/media/feature.mkv",
    ])

    process.stdout.end(`|+ Tracks
| + Track
|  + Track number: 1 (track ID for mkvmerge & mkvextract: 0)
|  + Track type: video
|  + Block addition mapping
|   + Block addition ID type: 1685480259 (dvcC)
|  + Block addition mapping
|   + Block addition ID type: 1752589125 (hvcE)
|+ Cluster
`)
    await waitForSpawn()
    process.emit("close", 0, null)

    expect(
      (await mappingsPromise).map(({ name }) => name),
    ).toEqual(["dvcC", "hvcE"])
  })

  test("reports no mappings for a non-Matroska file without spawning mkvinfo", async () => {
    expect(
      await firstValueFrom(
        getBlockAdditionMappings("/media/feature.mp4"),
      ),
    ).toEqual([])
    expect(spawnRecords).toEqual([])
  })

  test("fails when mkvinfo cannot read the file", async () => {
    const mappingsPromise = firstValueFrom(
      getBlockAdditionMappings("/media/broken.mkv").pipe(
        toArray(),
      ),
    )
    await waitForSpawn()

    const { process } = getLatestSpawn()
    // mkvinfo v92 prints its errors on stdout, not stderr.
    process.stdout.end(
      "(MKVInfo) No EBML head found. This file is probably not a Matroska file.\n",
    )
    await waitForSpawn()
    process.emit("close", 2, null)

    await expect(mappingsPromise).rejects.toThrow(
      "mkvinfo exited with code 2: (MKVInfo) No EBML head found.",
    )
  })

  test("fails, instead of crashing, when mkvinfo cannot start", async () => {
    const mappingsPromise = firstValueFrom(
      getBlockAdditionMappings("/media/feature.mkv"),
    )
    await waitForSpawn()

    const { process } = getLatestSpawn()
    process.emit(
      "error",
      Object.assign(new Error("spawn mkvinfo ENOENT"), {
        code: "ENOENT",
      }),
    )
    process.emit("close", -2, null)

    await expect(mappingsPromise).rejects.toThrow(
      "spawn mkvinfo ENOENT",
    )
  })
})
