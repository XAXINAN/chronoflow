package com.chronocloud.chronoflow.admin.model;

public record AdminLoginRow(long id, String username, String passwordHash, String role, boolean disabled) {}
