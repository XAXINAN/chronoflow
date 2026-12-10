package com.chronocloud.chronoflow.auth.security;

public record AdminPrincipal(long id, Long tenantId, String role, String username) {}
