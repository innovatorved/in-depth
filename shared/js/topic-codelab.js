/**
 * Topic Guided CodeLab Controller - In-Depth Engineering Series
 * Connects topic guided lab cards to @innovatorved/code-lab@0.8.0 workbench
 * with course-scoped storagePrefix (`indepth:<course>:codelab:`).
 */
(function () {
  'use strict';

  function getStoragePrefix() {
    const courseId = (window.COURSE && window.COURSE.id) || 'system-design';
    return 'indepth:' + courseId + ':codelab:';
  }

  function openTopicCodeLab(slug, mode, stepIndex) {
    if (window.App && typeof window.App.openTopicCodeLab === 'function') {
      return window.App.openTopicCodeLab(slug, mode, stepIndex);
    }
  }

  window.TopicCodeLab = {
    getStoragePrefix: getStoragePrefix,
    openTopicCodeLab: openTopicCodeLab
  };
})();
