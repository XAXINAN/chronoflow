package com.chronocloud.chronoflow.auth.security;

public record AdminPrincipal(long id, String role, String username) {}
