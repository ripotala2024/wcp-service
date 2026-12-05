package org.jeecg.wcp.foundation.project.domain;

public record Project(String id, String tenantId, String name, String stage, String revision, String status) {
    public static String validatedName(String name) {
        if (name == null || name.isBlank() || name.codePointCount(0, name.length()) > 200
                || name.codePoints().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("invalid project name");
        }
        return name.strip();
    }
}
