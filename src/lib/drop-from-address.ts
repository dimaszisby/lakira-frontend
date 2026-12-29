/** Takes a flag that a page has read out of the address, so that a reload does not say it again. */
export const dropFromAddress = (param: string): void => {
  const url = new URL(window.location.href);
  url.searchParams.delete(param);
  window.history.replaceState(window.history.state, "", url);
};
