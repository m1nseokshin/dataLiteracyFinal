// 공통 앞부분: Dreamina 작업 공간을 이어서 쓰고 p1 페이지를 잡는다. (ego-browser nodejs에 이어 붙여 쓴다)
const SPACE_NAME = "dreamina seedance deck scenes";
const entry = (await listTaskSpaces()).find((s) => s.name === SPACE_NAME);
const task = !entry
  ? await taskSpace(SPACE_NAME)
  : entry.ownership === "user"
    ? await claimTaskSpace(entry.id)
    : entry.ownership === "agentDelegatedToUser"
      ? await takeOverTaskSpace(entry.id)
      : await taskSpace(entry.id);
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page));
const sleep = (ms) => page.waitForTimeout(ms);
