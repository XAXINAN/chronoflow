package com.chronocloud.chronoflow.auth.model;

public record ProfileResponse(long id, String phone, String chronoflow_number,
                              String chronoflow_number_change_available_at, String nickname,
                              String avatar_url, String nickname_change_available_at,
                              String email, boolean real_name_verified,
                              boolean real_name_configured, String real_name_status,
                              String real_name, String real_name_id_number_masked) {}
