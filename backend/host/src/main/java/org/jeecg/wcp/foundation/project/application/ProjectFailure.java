package org.jeecg.wcp.foundation.project.application;

public final class ProjectFailure extends RuntimeException {
    public enum Kind { UNAUTHENTICATED, FORBIDDEN, INVALID_INPUT, COMMAND_CONFLICT, REVISION_CONFLICT, CONFIGURATION_UNAVAILABLE, CALCULATION_LIMIT }
    private final Kind kind;
    public ProjectFailure(Kind kind) { super(kind.name()); this.kind = kind; }
    public Kind kind() { return kind; }
}
